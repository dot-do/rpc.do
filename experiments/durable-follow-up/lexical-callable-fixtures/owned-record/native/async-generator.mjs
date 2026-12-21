const trace = []
globalThis.observe = value => trace.push(value)
try {
  const {latest} = process.argv[2] === 'throw' ? await import('../async-generator/throw.mjs') : await import('../async-generator/break.mjs')
  console.log(JSON.stringify({trace,latest}))
} catch(reason) {
  if (reason !== 42) throw reason
  console.log(JSON.stringify({trace,reason}))
}
