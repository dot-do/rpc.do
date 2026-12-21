const fixture=process.argv[2],trace=[];
const [primitive,match,other]=({'bigint':[9007199254740993n,9007199254740993n,9007199254740992n],'bigint-cross':[7n,7n,7],'string-cross':['7','7',7],'unicode':['é😀','\u00e9😀','e\u0301😀'],'specifier':['../fixture.mjs','../fixture.mjs','./fixture.mjs']})[fixture];
const first=new TypeError('fixed',{cause:7}),rows=[5,8];
function pulse(i){
  queueMicrotask(()=>{
    trace.push('pulse-'+i);
    if(i<(fixture==='mixed'?6:3))pulse(i+1);
  });
}
pulse(1);
let rejection,caught=[];
const project=reason=>typeof reason==='bigint'?{kind:'bigint',value:String(reason)}:
  reason===first?{kind:'owned-error',name:reason.name,cause:reason.cause}:reason;
try{
  for(const item of rows){
    try{
      trace.push(item);
      await (item===5?Promise.reject(primitive):Promise.reject(first));
    }catch(reason){
      caught.push(project(reason));
      await Promise.resolve(21);
      if(reason===match)trace.push(61);
      if(Object.is(reason,match)){
        trace.push(62);
        if(fixture==='mixed')continue;
      }
      if(reason===other)trace.push(63);
      throw reason;
    }finally{
      trace.push(70);
      await Promise.resolve(22);
      trace.push(71);
    }
  }
}catch(reason){rejection=project(reason)}
console.log(JSON.stringify({trace,rejection,caught}));
