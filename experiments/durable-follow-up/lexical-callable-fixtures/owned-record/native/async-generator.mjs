const trace = []
globalThis.observe = value => trace.push(value)
try {
  const fixtures={
    throw:()=>import('../async-generator/throw.mjs'),
    break:()=>import('../async-generator/break.mjs'),
    exhaust:()=>import('../async-generator/exhaust.mjs'),
    continue:()=>import('../async-generator/continue.mjs'),
  }
  const {latest}=await fixtures[process.argv[2]]()
  console.log(JSON.stringify({trace,latest}))
} catch(reason) {
  if (reason !== 42) throw reason
  console.log(JSON.stringify({trace,reason}))
}
