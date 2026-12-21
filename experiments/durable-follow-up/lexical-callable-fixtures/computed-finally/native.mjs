const trace=[];
globalThis.observe=value=>trace.push(value);
const cases={fulfilled:'./fulfilled/entry.mjs',retained:'./retained/entry.mjs',rejected:'./rejected/entry.mjs',thrown:'./thrown/entry.mjs',anyreject:'./anyreject/entry.mjs'};
const {latest}=await import(cases[process.argv[2]]);
await new Promise(setImmediate);
console.log(JSON.stringify({trace,latest}));
