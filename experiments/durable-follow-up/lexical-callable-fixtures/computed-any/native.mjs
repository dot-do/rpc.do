const trace=[];
globalThis.observe=value=>trace.push(value);
const cases={recover:'./recover/entry.mjs',orderedleft:'./orderedleft/entry.mjs',orderedright:'./orderedright/entry.mjs',brand:'./brand/entry.mjs'};
const {latest}=await import(cases[process.argv[2]]);
await new Promise(setImmediate);
console.log(JSON.stringify({trace,latest}));
