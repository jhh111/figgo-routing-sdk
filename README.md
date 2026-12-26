# Figgo Routing SDK

Split orders across drivers, sequence pickups before deliveries and replan from coordinates. No map key required. Coordinates give straight-line estimates. Supply your own directed distances and times for street costs. SDK 1.4.0 compresses larger requests and can reuse unchanged road data. Check constraints and results before dispatch.

[Try 10 fictional orders without a key](https://routing.figgoapp.com/?src=github&split=60#playground) · [Get a key](https://routing.figgoapp.com/?src=github#account) · [API contract](https://routing.figgoapp.com/openapi.json) · [Guía en español](https://routing.figgoapp.com/guide.md)

## Validate before spending credits

Use the installations below. Node 1.0.0 ignores the options argument and can spend credits. Replace it before using quotes. Verify the installed version before making a request. Test only with fictional or properly de-identified data.

En Node 1.0.0 la opción de cotizar se ignora y puede consumir créditos. Instala la versión indicada antes de validar. Las cotizaciones no entregan rutas. Un cálculo nuevo de ejemplo sí consume un crédito.

~~~js
import { optimize } from 'figgo-routing';
const check = await optimize(plan, requestId, process.env.FIGGO_KEY, {mode:'quote'});
if (check.debited !== 0 || !check.quote?.feasible || check.quote.action !== 'run')
  throw new Error('Review the quote before continuing');
~~~

~~~python
from figgo_routing import optimize
check = optimize(plan, request_id, mode='quote')
if check['debited'] != 0 or not check['quote']['feasible'] or check['quote']['action'] != 'run':
    raise ValueError('Review the quote before continuing')
~~~

The examples below run an actual calculation. Each new success uses one credit.

## Node.js 22+ and TypeScript

~~~sh
npm install https://routing.figgoapp.com/kit/figgo-routing-1.4.0.tgz
~~~

~~~js
import { optimize } from 'figgo-routing';
const result = await optimize({
  drivers: [{id:'A', start:{lat:19.05,lng:-98.2}}],
  orders: [{id:'101',pickup:{lat:19.06,lng:-98.2},delivery:{lat:19.08,lng:-98.19}}]
}, 'node-sample-1');
console.log(result.feasible, result.routes);
~~~

## Python 3.10+

~~~sh
python -m pip install https://routing.figgoapp.com/kit/figgo_routing-1.4.0-py3-none-any.whl
~~~

~~~python
from figgo_routing import optimize
result = optimize({
    "drivers":[{"id":"A","start":{"lat":19.05,"lng":-98.2}}],
    "orders":[{"id":"101","delivery":{"lat":19.08,"lng":-98.19}}]
}, "python-sample-1")
print(result["feasible"], result["routes"])
~~~

Store FIGGO_KEY only on your server. Each example uses one credit on first success. Give every new plan a unique, durable request ID and retry that plan with the same ID, even after a timeout. Stop on HTTP 402. Respect Retry-After on 429. Never expose keys in client code or in chat. Use synthetic data for examples.

## Integrations

- Import postman.json with a private local FIGGO_KEY variable. The example costs two credits on success.
- Import n8n.json into an inactive workflow and execute it manually for a fictional preview. For Make use the instructions in AUTOMATION.md.
- In Google Sheets, paste sheets.gs into a blank Apps Script project attached to a test spreadsheet. Follow AUTOMATION.md.
- For Cursor use cursor.json. In Codex use `codex mcp add figgo-routing --url https://routing.figgoapp.com/mcp`. The remote MCP server only balances aggregate loads and previews synthetic routes. It cannot dispatch or spend credits.

## En español

Prueba [el simulador](https://routing.figgoapp.com/?src=github#playground) con datos ficticios. Los ejemplos de Node y Python usan una clave de servidor. Para dos conductores asigna porcentajes que sumen 100. Usa min y max para limitar pedidos por conductor. Revisa los horarios antes de salir. Las distancias son en línea recta.

The MIT license covers the client code in this repository. Use of the hosted service is subject to [Figgo terms](https://routing.figgoapp.com/terms-en.html) and [privacy notice](https://routing.figgoapp.com/privacy-en.html).
