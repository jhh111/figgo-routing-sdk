import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read = f => fs.readFileSync(f,'utf8');
const run = async body => {
  const response = await fetch('https://routing.figgoapp.com/mcp',{method:'POST',headers:{Accept:'application/json, text/event-stream','Content-Type':'application/json'},body});
  assert.equal(response.status,200);
  return response.text();
};
const n8n = JSON.parse(read('n8n.json'));
assert.equal(n8n.active,false);
const payload=n8n.nodes[1].parameters.body;
assert.deepEqual(JSON.parse(payload),JSON.parse(read('make-body.json')));
assert.deepEqual(JSON.parse(await run(payload)).result.structuredContent.routes.map(r=>r.orders),[6,4]);
let request;
const ctx={UrlFetchApp:{fetch:(url,opts)=>{assert.equal(url,'https://routing.figgoapp.com/mcp');request=opts.payload;return {getResponseCode:()=>200,getContentText:()=>ctx.reply}}}};
vm.runInNewContext(read('sheets.gs'),ctx);
try {ctx.FIGGO_SPLIT(101,60)} catch {}
ctx.reply=await run(request);
assert.equal(JSON.stringify(ctx.FIGGO_SPLIT(101,60)),'[[61,40]]');
console.log('Remote previews and Sheets adapter passed');
