const trace=[];
globalThis.observe=value=>trace.push(value);
const cases={settled:'./settled/entry.mjs',reason:'./reason/entry.mjs',racefirst:'./racefirst/entry.mjs',racefail:'./racefail/entry.mjs'};
let result;
try { const {latest}=await import(cases[process.argv[2]]);result={latest}; }
catch(reason){result={reason};}
await new Promise(setImmediate);
console.log(JSON.stringify({trace,...result}));
