const trace=[]
globalThis.observe=value=>trace.push(value)
const cases={a:()=>import('./a/entry.mjs'),b:()=>import('./b/entry.mjs')}
const {latest}=await cases[process.argv[2]]()
console.log(JSON.stringify({trace,latest}))
