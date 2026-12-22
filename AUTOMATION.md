# Run a fictional 60/40 split

## n8n

Import n8n.json using Import from File. Leave the workflow inactive. Run once with the manual trigger. Read result.structuredContent.routes in the HTTP response. Ten fictional deliveries should be assigned six and four. No token, webhook or scheduled polling is needed.

## Make

Create a scenario. Add HTTP → Make a request. Use POST to https://routing.figgoapp.com/mcp and choose no authentication. Set Accept to application/json, text/event-stream. Select JSON with content type application/json and paste make-body.json into the raw body. Parse the response. Choose Run once and inspect result.structuredContent.routes. Do not schedule repeated calls. This file is a request template for the HTTP module.

## Google Sheets

On a blank test sheet, open Extensions → Apps Script. Paste sheets.gs and save. In an empty cell use =FIGGO_SPLIT(101,60) with the separator used in your locale. Leave the neighboring cell empty. Expected counts are 61 and 40. Only the order count and target percentage are needed. This function calls the public MCP endpoint. Avoid filling thousands of rows or frequent automatic refreshes.

## Safety

Use fictional coordinates in the public preview. Pass no credentials, delivery addresses, customer identifiers or driver names. Review results before operational use. Stop and wait after a 429 response.
