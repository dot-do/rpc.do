const fixture = process.argv[2]
if (fixture !== 'success' && fixture !== 'detached') throw Error('Unknown native fixture')
const trace = []
globalThis.observe = value => trace.push(value === undefined ? { kind: 'undefined' } : value)
try {
  const result = fixture === 'success' ? await import('../prototype/success.mjs') : await import('../prototype/detached.mjs')
  console.log(JSON.stringify({ trace, latest: result.latest }))
} catch (error) {
  console.log(JSON.stringify({ trace, error: error.name }))
}
