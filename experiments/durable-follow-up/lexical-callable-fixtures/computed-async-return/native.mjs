const trace=[];
globalThis.observe=value=>trace.push(value);
const cases={fulfilled:'./fulfilled/entry.mjs',rejection:'./rejection/entry.mjs',recovered:'./recovered/entry.mjs',getthrow:'./getthrow/entry.mjs'};
const {latest}=await import(cases[process.argv[2]]);
await Promise.resolve();
console.log(JSON.stringify({trace,latest}));
