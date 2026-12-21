const [kind,mode]=process.argv[2].split('-'),trace=[];
const primitive={undefined:undefined,null:null,false:false,zero:0}[kind];
const first=new TypeError('fixed',{cause:7}),rows=[5,8];
function pulse(i){
  queueMicrotask(()=>{
    trace.push('pulse-'+i);
    if(i<(mode==='mixed'?6:3))pulse(i+1);
  });
}
pulse(1);
let rejection,identity,caught=[];
try{
  for(const item of rows){
    try{
      trace.push(item);
      await (item===5?Promise.reject(primitive):Promise.reject(first));
    }catch(reason){
      trace.push(60);
      caught.push(reason===undefined?{kind:'undefined'}:reason===first?'error:first':reason);
      await Promise.resolve(21);
      if(reason===primitive){
        trace.push(61);
        if(mode==='mixed')continue;
      }
      if(reason===first)trace.push(62);
      throw reason;
    }finally{
      trace.push(70);
      await Promise.resolve(22);
      trace.push(71);
    }
  }
}catch(reason){
  identity=reason===first?'first':undefined;
  rejection=reason===undefined?{kind:'undefined'}:reason===first?{kind:'owned-error',name:reason.name,cause:reason.cause}:reason;
}
console.log(JSON.stringify({trace,rejection,identity,caught}));
