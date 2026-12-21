const trace=[]
globalThis.observe=n=>trace.push(n===undefined?{kind:'undefined'}:n)
const {latest}=await import('../async-generator-direct/entry.mjs')
console.log(JSON.stringify({trace,latest}))
