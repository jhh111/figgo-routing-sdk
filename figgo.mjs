import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
const compress = promisify(gzip);
const pointKey = (p) => p.lat + ',' + p.lng;
const digest = (s) => createHash('sha256').update(s).digest('hex');
const tables = new Map();

// An omitted endpoint may come from account defaults. Only explicit null means
// there is no endpoint. Never round coordinates or infer a reverse cost.
export function compactPlan(plan) {
  if (!plan.road) return plan;
  const { points, distanceKm, minutes } = plan.road;
  const n = points?.length;
  if (
    !n ||
    n > 200 ||
    points.some(
      (p) =>
        Object.keys(p).length !== 2 ||
        !Number.isFinite(p.lat) ||
        !Number.isFinite(p.lng) ||
        Math.abs(p.lat) > 90 ||
        Math.abs(p.lng) > 180,
    ) ||
    new Set(points.map(pointKey)).size !== n ||
    Object.keys(plan.road).length !== 3 ||
    [distanceKm, minutes].some(
      (m) =>
        !Array.isArray(m) ||
        m.length !== n ||
        m.some(
          (row, i) =>
            !Array.isArray(row) ||
            row.length !== n ||
            row[i] !== 0 ||
            row.some((x) => !Number.isFinite(x) || x < 0 || x > 1e6),
        ),
    )
  )
    throw Error('Invalid directed road table');
  if (plan.drivers.some((d) => d.start === undefined || d.end === undefined)) return plan;
  const active = new Set();
  function add(p) {
    if (p) active.add(pointKey(p));
  }
  for (const d of plan.drivers) {
    add(d.start);
    add(d.end);
  }
  for (const o of plan.orders) {
    add(o.delivery);
    if (!['onboard', 'delivery_only'].includes(o.state)) add(o.pickup);
  }
  const keep = points.flatMap((p, i) => (active.has(pointKey(p)) ? [i] : []));
  if (keep.length !== active.size) throw Error('Missing active location in road table');
  if (keep.length === n) return plan;
  const select = (m) => keep.map((i) => keep.map((j) => m[i][j]));
  return {
    ...plan,
    road: {
      points: keep.map((i) => points[i]),
      distanceKm: select(distanceKm),
      minutes: select(minutes),
    },
  };
}

// Only split an already assigned operation. A fleet optimizer must handle
// unassigned orders, percentage balancing and reassignment of open capacity.
export function affectedPlans(before, after) {
  function split(plan) {
    const ids = new Set(plan.drivers.map((d) => d.id));
    if (
      plan.live ||
      ids.size !== plan.drivers.length ||
      plan.drivers.some((d) => d.percent != null) ||
      new Set(plan.orders.map((o) => o.id)).size !== plan.orders.length ||
      plan.orders.some((o) => !ids.has(o.driverId))
    )
      throw Error('Use fleet planning for unassigned or percentage-based work');
    return plan.drivers.flatMap((d) => {
      const orders = plan.orders.filter((o) => o.driverId === d.id);
      if (
        [...(d.sequence ?? []), ...(d.lockedPrefix ?? [])].some(
          (id) => !orders.some((o) => o.id === id),
        )
      )
        throw Error('Update commitments before replanning');
      return orders.length ? [compactPlan({ ...plan, drivers: [d], orders })] : [];
    });
  }
  const old = new Map(split(before).map((p) => [p.drivers[0].id, JSON.stringify(p)]));
  return split(after).filter((p) => old.get(p.drivers[0].id) !== JSON.stringify(p));
}

function patch(road, prev) {
  if (!prev || prev.expires <= Date.now()) return;
  const ids = road.points.map((p) => prev.positions.get(pointKey(p)));
  const changes = [];
  for (let i = 0; i < ids.length; i++)
    for (let j = 0; j < ids.length; j++) {
      if (i === j) continue;
      const a = ids[i],
        b = ids[j],
        km = road.distanceKm[i][j],
        time = road.minutes[i][j];
      if (
        a === undefined ||
        b === undefined ||
        prev.distanceKm[a][b] !== km ||
        prev.minutes[a][b] !== time
      )
        changes.push([i, j, km, time]);
      if (changes.length > 4096) return;
    }
  const delta = { points: road.points, changes };
  if (JSON.stringify(delta).length < JSON.stringify(road).length) return delta;
}

// Node 22+. Pass the same request ID on retries, including after timeouts.
export class RoutingError extends Error {
  name = 'RoutingError';
}

export async function optimize(plan, requestId, key = process.env.FIGGO_KEY, options = {}) {
  if (
    !options ||
    typeof options !== 'object' ||
    Array.isArray(options) ||
    Object.keys(options).some((k) => k !== 'mode' && k !== 'coverShortfall')
  )
    throw Error('Invalid planning options');
  const mode = Object.hasOwn(options, 'mode') ? options.mode : 'strict';
  const { coverShortfall = false } = options;
  if (
    !['strict', 'quote', 'advisory'].includes(mode) ||
    typeof coverShortfall !== 'boolean' ||
    (coverShortfall && mode !== 'strict')
  )
    throw Error('Invalid planning options');
  if (
    typeof key !== 'string' ||
    !key ||
    typeof requestId !== 'string' ||
    !/^[\w.:-]{1,96}$/.test(requestId ?? '')
  )
    throw Error('Supply FIGGO_KEY and request ID');
  const full = compactPlan(plan);
  const slot = full.road && digest(JSON.stringify([key, plan.drivers.map((d) => d.id)]));
  const prev = slot && tables.get(slot);
  const delta = slot && patch(full.road, prev);
  const body = JSON.stringify(full);
  const transmit = async (partial) => {
    const data = partial ? JSON.stringify({ ...full, road: partial }) : body;
    const size = Buffer.byteLength(data);
    const packed = size >= 4096 && size <= 2_000_000 ? await compress(data) : null;
    const smaller = packed && packed.length < size;
    return fetch('https://routing.figgoapp.com/api/routing/v1/optimize', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: {
        ...(slot ? { 'X-Figgo-Road-Cache': '1' } : {}),
        ...(partial ? { 'X-Figgo-Road-Base': prev.ref } : {}),
        'Content-Type': smaller ? 'application/gzip' : 'application/json',
        'Accept-Encoding': 'gzip',
        Authorization: 'Bearer ' + key,
        'Idempotency-Key': requestId,
        'X-Figgo-Mode': mode,
        ...(coverShortfall ? { 'X-Figgo-Top-Up': 'if-needed' } : {}),
      },
      body: smaller ? packed : data,
    });
  };
  let response = await transmit(delta);
  if (
    delta &&
    response.status === 409 &&
    (
      await response
        .clone()
        .json()
        .catch(() => null)
    )?.error === 'road_cache_miss'
  ) {
    response = await transmit(null);
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw Object.assign(new RoutingError(data?.message || 'Routing request failed'), {
      status: response.status,
      code: data?.error,
      requestId: data?.requestId ?? requestId,
      details: data?.details,
      retryAfter: response.headers.get('retry-after'),
    });
  }
  const ref = slot && response.headers.get('x-figgo-road-ref');
  if (ref && /^[a-f0-9]{64}$/.test(ref)) {
    // Snapshot the exact transmitted values even if the caller mutated the plan in flight.
    const road = JSON.parse(body).road;
    tables.delete(slot);
    if (tables.size >= 64) tables.delete(tables.keys().next().value);
    tables.set(slot, {
      ref,
      positions: new Map(road.points.map((p, i) => [pointKey(p), i])),
      distanceKm: road.distanceKm.map(row => Float64Array.from(row)),
      minutes: road.minutes.map(row => Float64Array.from(row)),
      expires: Date.now() + 14 * 60_000,
    });
  }
  return response.json();
}
