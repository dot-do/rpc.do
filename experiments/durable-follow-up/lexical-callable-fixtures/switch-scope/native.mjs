const trace = []
globalThis.observe = value => trace.push(value)
try {
  const { latest } = await import(process.argv[2] === 'direct' ? './direct.mjs' : './entry.mjs')
  console.log(JSON.stringify({ trace, latest }))
} catch (error) {
  console.log(JSON.stringify({ trace, error: error.name }))
}
