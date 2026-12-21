const mode=process.argv[2],trace=[];
const record={value:17},first=Symbol('shared label'),second=Symbol('shared label');
const table={[first]:27,[second]:29},caught=[];
const reasonKind=reason=>reason===0?0:reason===record?{kind:'opaque-owned-record'}:reason===second?{kind:'opaque-owned-symbol'}:'unexpected'
function pulse(i){queueMicrotask(()=>{trace.push('pulse-'+i);if(i<(mode==='triple'?9:6))pulse(i+1)})}
pulse(1);
let rejection;
try{
  for(const item of (mode==='triple'?[5,8,9]:[5,8])){
    try{
      trace.push(item);
      await (item===5?Promise.reject(0):item===8?Promise.reject(record):Promise.reject(second));
    }catch(reason){
      caught.push(reasonKind(reason));
      await Promise.resolve(21);
      if(reason===0){trace.push(41);continue}
      if(reason===record){trace.push(reason.value);if(mode==='triple')continue}
      if(reason===second)trace.push(table[reason]);
      throw reason;
    }finally{
      trace.push(70);await Promise.resolve(22);trace.push(71);
    }
  }
}catch(reason){rejection=reasonKind(reason)}
console.log(JSON.stringify({trace,caught,rejection}));
