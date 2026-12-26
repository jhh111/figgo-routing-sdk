from unittest.mock import patch
from figgo_routing import optimize
import json
with patch('http.client.HTTPSConnection') as client:
    response = client.return_value.getresponse.return_value
    response.status = 200
    response.getheader.return_value = None
    response.read.return_value = b'{"debited":0,"quote":{"action":"run","feasible":true}}'
    with open('sample.json') as source:
        assert optimize(json.load(source), 'offline', 'test-only', mode='quote')['debited'] == 0
    headers = client.return_value.request.call_args.args[3]
    assert headers['X-Figgo-Mode'] == 'quote' and 'X-Figgo-Top-Up' not in headers
