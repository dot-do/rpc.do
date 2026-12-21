const trace=[], timeline=[];
globalThis.observe=value=>{
  trace.push(value);timeline.push(value);
  if(value===1)queueMicrotask(()=>timeline.push('pulse'));
};
const cases={seven:'./seven/native/entry.mjs',zero:'./zero/native/entry.mjs',failure:'./failure/native/entry.mjs'};
let ports,reason;
try {
  const ns=await import(cases[process.argv[2]]);
  ports={copied:ns.copied,latest:ns.latest,withHole:ns.withHole};
}catch(error){reason=error;}
console.log(JSON.stringify({trace,timeline,ports,reason}));
