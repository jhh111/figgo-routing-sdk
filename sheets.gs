// Custom function for a test sheet. Pass only aggregate counts, never addresses.
/**
 * Allocate a whole number of orders to two drivers using a percentage.
 * @param {number} total Total orders, 1 to 5000.
 * @param {number} share First driver's percentage, e.g. 60.
 * @return Two cells with assigned counts.
 * @customfunction
 */
function FIGGO_SPLIT(total,share) {
  if(!Number.isInteger(total)||total<1||total>5000||!Number.isInteger(share)||share<0||share>100) throw Error("Check orders and percentage");
  const response=UrlFetchApp.fetch('https://routing.figgoapp.com/mcp',{
    method:'post',contentType:'application/json',headers:{Accept:'application/json, text/event-stream'},
    followRedirects:false,muteHttpExceptions:true,
    payload:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'balance_workload',arguments:{orders:total,drivers:[{percent:share},{percent:100-share}]}}})
  });
  if(response.getResponseCode()!==200)throw Error("Try again later");
  const result=JSON.parse(response.getContentText()).result;
  if(!result||result.isError)throw Error("Check driver limits");
  return [result.structuredContent.drivers.map(d=>d.total)];
}
