const trace=[];
globalThis.observe=value=>trace.push(value);
const cases={resolved:'./resolved/entry.mjs',before:'./before/entry.mjs',noncallable:'./noncallable/entry.mjs'};
let result;
try { const {latest}=await import(cases[process.argv[2]]);result={latest}; }
catch(reason){result={reason};}
await Promise.resolve();
console.log(JSON.stringify({trace,...result}));
