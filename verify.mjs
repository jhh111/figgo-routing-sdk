import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {optimize} from './figgo.mjs';
const read=f=>readFileSync(f,'utf8');
const v=JSON.parse(read('package.json')).version;
assert.equal(/^version = "(.+)"$/m.exec(read('pyproject.toml'))[1],v);
for(const name of ['figgo-routing-'+v+'.tgz','figgo_routing-'+v+'-py3-none-any.whl'])
  assert(read('README.md').includes('https://routing.figgoapp.com/kit/'+name));
let calls=0;
globalThis.fetch=async (url,{headers})=>{
  assert.equal(headers['X-Figgo-Mode'],'quote');
  assert.equal(headers['X-Figgo-Top-Up'],undefined);
  calls++;
  return Response.json({debited:0,quote:{feasible:true,action:'run'}});
};
const result=await optimize(JSON.parse(read('sample.json')),'offline','synthetic',{mode:'quote'});
assert.equal(result.debited,0);
assert.equal(calls,1);
