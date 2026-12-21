const fixture = process.argv[2]
const trace = []
globalThis.observe = value => trace.push(value === undefined ? { kind: 'undefined' } : value)
try {
  let result
  if (fixture === 'success') result = await import('../accessor/success.mjs')
  else if (fixture === 'abrupt') result = await import('../accessor/abrupt.mjs')
  else if (fixture === 'no-setter') result = await import('../accessor/no-setter.mjs')
  else throw Error('Unknown native fixture')
  console.log(JSON.stringify({ trace, latest: result.latest }))
} catch (error) {
  console.log(JSON.stringify({ trace, error: typeof error === 'number' ? error : error.name }))
}
