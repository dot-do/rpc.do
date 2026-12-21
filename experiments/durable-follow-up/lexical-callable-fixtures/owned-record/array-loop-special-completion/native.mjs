const fixture=process.argv[2],trace=[];
const primitive=fixture==='positive-infinity'?Infinity:fixture==='negative-infinity'?-Infinity:NaN;
const first=new TypeError('fixed',{cause:7}),rows=[5,8];
function pulse(i){
  queueMicrotask(()=>{
    trace.push('pulse-'+i);
    if(i<(fixture==='mixed'?6:3))pulse(i+1);
  });
}
pulse(1);
let rejection,caught=[];
const project=reason=>Object.is(reason,primitive)?{kind:'number-special',value:fixture==='mixed'?'nan':fixture}:
  reason===first?{kind:'owned-error',name:reason.name,cause:reason.cause}:reason;
try{
  for(const item of rows){
    try{
      trace.push(item);
      await (item===5?Promise.reject(primitive):Promise.reject(first));
    }catch(reason){
      caught.push(project(reason));
      await Promise.resolve(21);
      if(reason===reason)trace.push(61);
      if(Object.is(reason,primitive)){
        trace.push(62);
        if(fixture==='mixed')continue;
      }
      if(Object.is(reason,fixture==='negative-infinity'?Infinity:-Infinity))trace.push(63);
      throw reason;
    }finally{
      trace.push(70);
      await Promise.resolve(22);
      trace.push(71);
    }
  }
}catch(reason){rejection=project(reason)}
console.log(JSON.stringify({trace,rejection,caught}));
