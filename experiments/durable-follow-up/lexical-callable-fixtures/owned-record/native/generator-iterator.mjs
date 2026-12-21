const trace = []
globalThis.observe = value => trace.push(value)
try {
  const {latest} = process.argv[2] === 'throw' ? await import('../generator-iterator/throw.mjs') :
    await import('../generator-iterator/normal.mjs')
  console.log(JSON.stringify({trace,latest}))
} catch(reason) {
  if (reason !== 42) throw reason
  console.log(JSON.stringify({trace,reason}))
}
