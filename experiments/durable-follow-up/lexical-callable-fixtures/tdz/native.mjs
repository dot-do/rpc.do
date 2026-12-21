const trace = []
globalThis.observe = (value) => trace.push(value)
try {
  await import('./entry.mjs')
} catch (error) {
  console.log(JSON.stringify({ trace, error: error.name }))
}
