const timeline=[],trace=[];
globalThis.observe=value=>{
  timeline.push(value);
  trace.push(value);
  if(value===1)queueMicrotask(()=>timeline.push('pulse'));
};
let ports,reason;
try {
  const ns=process.argv[2]==='failure'?await import('./failure/native/entry.mjs'):await import('./success/native/entry.mjs');
  ports={copied:ns.copied,latest:ns.latest,withHole:ns.withHole};
}catch(error){reason=error;}
console.log(JSON.stringify({timeline,trace,ports,reason}));
