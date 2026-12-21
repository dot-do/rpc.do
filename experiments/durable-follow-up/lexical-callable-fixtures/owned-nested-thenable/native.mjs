const trace=[];
globalThis.observe=value=>trace.push(value);
const cases={resolved:'./resolved/entry.mjs',innerreject:'./innerreject/entry.mjs',getterthrow:'./getterthrow/entry.mjs'};
let result;
try { const {latest}=await import(cases[process.argv[2]]);result={latest}; }
catch(reason){result={reason};}
await Promise.resolve();
console.log(JSON.stringify({trace,...result}));
