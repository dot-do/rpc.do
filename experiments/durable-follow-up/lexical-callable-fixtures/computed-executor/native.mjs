const trace=[];
globalThis.observe=value=>trace.push(value);
const cases={fulfilled:'./fulfilled/entry.mjs',before:'./before/entry.mjs',reject:'./reject/entry.mjs',any:'./any/entry.mjs'};
const {latest}=await import(cases[process.argv[2]]);
await Promise.resolve();
console.log(JSON.stringify({trace,latest}));
