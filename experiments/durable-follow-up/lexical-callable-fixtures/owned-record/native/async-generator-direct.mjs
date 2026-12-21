const trace=[]
globalThis.observe=n=>trace.push(n===undefined?{kind:'undefined'}:n)
const {latest}=process.argv[2]==='next-next-return'?await import('../async-generator-direct/next-next-return.mjs'):
  await import('../async-generator-direct/entry.mjs')
console.log(JSON.stringify({trace,latest}))
