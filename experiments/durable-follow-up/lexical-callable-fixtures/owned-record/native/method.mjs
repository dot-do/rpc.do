const fixture = process.argv[2]
if (fixture !== 'success' && fixture !== 'failure') throw Error('Unknown native test fixture')
const trace = []
globalThis.observe = value => trace.push(value)
try {
  const result = fixture === 'success' ? await import('../method/success.mjs') : await import('../method/failure.mjs')
  console.log(JSON.stringify({ trace, latest: result.latest }))
} catch (error) {
  console.log(JSON.stringify({ trace, error: error.name }))
}
