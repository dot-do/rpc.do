const trace=[];
globalThis.observe=value=>trace.push(value);
const {latest}=await import('./entry.mjs');
await Promise.resolve();
console.log(JSON.stringify({trace,latest}));
