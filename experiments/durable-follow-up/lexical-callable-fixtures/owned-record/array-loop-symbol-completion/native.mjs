const mode=process.argv[2],trace=[];
const first=Symbol('equal label'),second=Symbol('equal label'),table={[first]:7,[second]:9},identities=[];
function pulse(i){queueMicrotask(()=>{trace.push('pulse-'+i);if(i<(mode==='second'?6:3))pulse(i+1)})}
pulse(1);
let rethrow;
try{
  for(const item of [5,8]){
    try{
      trace.push(item);
      await (item===5?Promise.reject(first):Promise.reject(second));
    }catch(reason){
      identities.push(reason===first?'first':reason===second?'second':'unexpected');
      await Promise.resolve(21);
      if(reason===first){
        trace.push(table[reason]);
        if(mode==='second')continue;
      }
      if(reason===second)trace.push(table[reason]);
      throw reason;
    }finally{
      trace.push(70);await Promise.resolve(22);trace.push(71);
    }
  }
}catch(reason){rethrow=reason===first?'first':reason===second?'second':'unexpected'}
console.log(JSON.stringify({trace,identities,rethrow}));
