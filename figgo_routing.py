"""Figgo Routing for Python 3.10+. Reuse the request ID after a timeout."""
import gzip
from array import array
import http.client
import json
import os
import re
from hashlib import sha256
from threading import Lock
from time import monotonic


class RoutingError(Exception):
    def __init__(self, status, retry_after, message, data=None, request_id=None):
        super().__init__(message)
        data = data if isinstance(data, dict) else {}
        self.code = data.get('error')
        self.details = data.get('details')
        self.request_id = data.get('requestId', request_id)
        self.status = status
        self.retry_after = retry_after


_tables = {}
_lock = Lock()


def _point(p):
    return p['lat'], p['lng']


def compact_plan(plan):
    """Trim inactive points only when driver endpoints are explicit."""
    if 'road' not in plan:
        return plan
    road = plan['road']
    points = road['points']
    n = len(points)
    if any(len(p) != 2 or type(p['lat']) not in (int, float) or type(p['lng']) not in (int, float)
           or not -90 <= p['lat'] <= 90 or not -180 <= p['lng'] <= 180 for p in points):
        raise ValueError('Invalid coordinates')
    if not 1 <= n <= 200 or len(set(map(_point, points))) != n or len(road) != 3:
        raise ValueError('Invalid directed road table')
    for m in (road['distanceKm'], road['minutes']):
        if len(m) != n or any(len(row) != n or row[i] != 0 or
                              any(type(x) not in (int, float) or not 0 <= x <= 1e6 for x in row)
                              for i, row in enumerate(m)):
            raise ValueError('Invalid directed road table')
    if any('start' not in d or 'end' not in d for d in plan['drivers']):
        return plan
    active = {_point(p) for d in plan['drivers'] for p in (d['start'], d['end']) if p}
    for order in plan['orders']:
        active.add(_point(order['delivery']))
        if order.get('pickup') and order.get('state') not in ('onboard', 'delivery_only'):
            active.add(_point(order['pickup']))
    keep = [i for i, p in enumerate(points) if _point(p) in active]
    if len(keep) != len(active):
        raise ValueError('Missing active location in road table')
    if len(keep) == n:
        return plan
    result = {'points': [points[i] for i in keep]}
    for name in ('distanceKm', 'minutes'):
        result[name] = [[road[name][i][j] for j in keep] for i in keep]
    return dict(plan, road=result)


def affected_plans(before, after):
    """Return only changed, assigned drivers with open orders. No network I/O."""
    def split(plan):
        ids = {d['id'] for d in plan['drivers']}
        if (plan.get('live') or len(ids) != len(plan['drivers'])
                or any(d.get('percent') is not None for d in plan['drivers'])
                or len({o['id'] for o in plan['orders']}) != len(plan['orders'])
                or any(o.get('driverId') not in ids for o in plan['orders'])):
            raise ValueError('Use fleet planning for unassigned or percentage-based work')
        result = {}
        for d in plan['drivers']:
            orders = [o for o in plan['orders'] if o['driverId'] == d['id']]
            if set(d.get('sequence', []) + d.get('lockedPrefix', [])) - {o['id'] for o in orders}:
                raise ValueError('Update commitments before replanning')
            if orders:
                result[d['id']] = compact_plan(dict(plan, drivers=[d], orders=orders))
        return result
    old = split(before)
    return [item for key, item in split(after).items() if old.get(key) != item]


def _diff(road, prev):
    if not prev or prev['expires'] <= monotonic():
        return None
    indices = [prev['positions'].get(_point(p)) for p in road['points']]
    changes = []
    for i, a in enumerate(indices):
        for j, b in enumerate(indices):
            if i == j:
                continue
            km, minutes = road['distanceKm'][i][j], road['minutes'][i][j]
            if a is None or b is None or prev['distanceKm'][a][b] != km or prev['minutes'][a][b] != minutes:
                changes.append([i, j, km, minutes])
                if len(changes) > 4096:
                    return None
    patch = dict(points=road['points'], changes=changes)
    return patch if len(json.dumps(patch)) < len(json.dumps(road)) else None


def optimize(plan, request_id, key=None, *, mode='strict', cover_shortfall=False):
    if (mode not in ('strict', 'quote', 'advisory') or not isinstance(cover_shortfall, bool)
            or (cover_shortfall and mode != 'strict')):
        raise ValueError('Invalid planning options')
    if not re.fullmatch(r'[A-Za-z0-9_.:-]{1,96}', request_id):
        raise ValueError('Supply a request ID')
    key = key or os.environ['FIGGO_KEY']
    full = compact_plan(plan)
    body = json.dumps(full, allow_nan=False, separators=(',', ':'))
    headers = {'Content-Type': 'application/json', 'Accept-Encoding': 'gzip', 'Authorization': 'Bearer ' + key,
               'Idempotency-Key': request_id, 'X-Figgo-Mode': mode}
    if cover_shortfall:
        headers['X-Figgo-Top-Up'] = 'if-needed'
    delta = None
    if 'road' in full:
        headers['X-Figgo-Road-Cache'] = '1'
        slot = sha256(json.dumps([key, [d['id'] for d in full['drivers']]]).encode()).digest()
        with _lock:
            prev = _tables.get(slot)
        delta = _diff(full['road'], prev)
    for attempt in range(2):
        connection = http.client.HTTPSConnection('routing.figgoapp.com', timeout=30)
        try:
            partial = delta and not attempt
            data = json.dumps(dict(full, road=delta), allow_nan=False, separators=(',', ':')) if partial else body
            current = {**headers, **({'X-Figgo-Road-Base': prev['ref']} if partial else {})}
            # json.dumps uses ensure_ascii=True, so character and byte lengths agree.
            if 4096 <= len(data) <= 2_000_000:
                packed = gzip.compress(data.encode('ascii'), compresslevel=6, mtime=0)
                if len(packed) < len(data):
                    data = packed
                    current['Content-Type'] = 'application/gzip'
            connection.request('POST', '/api/routing/v1/optimize', data, current)
            response = connection.getresponse()
            if response.status != 200:
                try:
                    error = json.load(response)
                except ValueError:
                    error = None
                if partial and response.status == 409 and isinstance(error, dict) and error.get('error') == 'road_cache_miss':
                    continue
                message = error.get('message') if isinstance(error, dict) else None
                raise RoutingError(response.status, response.getheader('Retry-After'),
                                   message or 'Routing error', error, request_id)
            ref = response.getheader('X-Figgo-Road-Ref')
            if 'road' in full and isinstance(ref, str) and re.fullmatch('[a-f0-9]{64}', ref):
                road = json.loads(body)['road']
                with _lock:
                    _tables.pop(slot, None)
                    if len(_tables) >= 64:
                        _tables.pop(next(iter(_tables)))
                    _tables[slot] = dict(ref=ref, expires=monotonic()+840,
                                         positions={_point(p): i for i, p in enumerate(road['points'])},
                                         distanceKm=[array('d', row) for row in road['distanceKm']],
                                         minutes=[array('d', row) for row in road['minutes']])
            if (response.getheader('Content-Encoding') or '').lower() == 'gzip':
                with gzip.GzipFile(fileobj=response) as stream:
                    return json.load(stream)
            return json.load(response)
        finally:
            connection.close()
