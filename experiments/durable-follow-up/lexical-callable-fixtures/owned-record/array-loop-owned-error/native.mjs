const fixture=process.argv[2],trace=[];
const first=new TypeError('fixed',{cause:7}), second=new TypeError('fixed',{cause:7});
const rows=[5,8,99];
function pulse(i){
  queueMicrotask(()=>{
    trace.push('pulse-'+i);
    if(i<5)pulse(i+1);
  });
}
pulse(1);
let output,rejection,identity;
try{
  for(const item of rows){
    try{
      trace.push(item);
      await (item===8&&fixture!=='success'?Promise.reject(fixture==='other'?second:first):Promise.resolve(11));
      if(item===99)break;
    }catch(reason){
      trace.push(reason.cause);
      await Promise.resolve(21);
      trace.push(reason.name);
      if(reason===first)trace.push(61);
      if(reason===second)trace.push(62);
      throw reason;
    }finally{
      trace.push(70);
      await (item===8&&fixture==='cleanup-reject'?Promise.reject(99):Promise.resolve(22));
      trace.push(71);
    }
  }
  output=rows[1];
  trace.push(output);
}catch(reason){
  identity=reason===first?'first':reason===second?'second':undefined;
  rejection=typeof reason==='number'?reason:{kind:'owned-error',name:reason.name,cause:reason.cause};
}
console.log(JSON.stringify({trace,output,rejection,identity}));
