const trace=[];
globalThis.observe=value=>trace.push(value);
const cases={bare:'./bare/entry.mjs',awaited:'./awaited/entry.mjs',bareful:'./bareful/entry.mjs',awaitful:'./awaitful/entry.mjs',getter:'./getter/entry.mjs'};
const {latest}=await import(cases[process.argv[2]]);
await Promise.resolve();
console.log(JSON.stringify({trace,latest}));
