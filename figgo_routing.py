"""Figgo Routing for Python 3.10+. Reuse the request ID after a timeout."""
import http.client
import json
import os
import re


class RoutingError(Exception):
    def __init__(self, status, retry_after, message):
        super().__init__(message)
        self.status = status
        self.retry_after = retry_after


def optimize(plan, request_id, key=None):
    if not re.fullmatch(r'[A-Za-z0-9_.:-]{1,96}', request_id):
        raise ValueError('Supply a request ID')
    connection = http.client.HTTPSConnection('routing.figgoapp.com', timeout=30)
    try:
        connection.request('POST', '/api/routing/v1/optimize', json.dumps(plan, allow_nan=False), {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + (key or os.environ['FIGGO_KEY']),
            'Idempotency-Key': request_id,
        })
        response = connection.getresponse()
        if response.status != 200:
            try:
                data = json.load(response)
            except ValueError:
                data = None
            message = data.get('message') if isinstance(data, dict) else None
            raise RoutingError(response.status, response.getheader('Retry-After'), message or 'Routing request failed')
        return json.load(response)
    finally:
        connection.close()
