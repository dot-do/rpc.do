const trace = []
globalThis.observe = value => trace.push(value === undefined ? { kind: 'undefined' } : value)
try {
  const { latest } = process.argv[2] === 'abrupt' ? await import('../array-spread/abrupt.mjs') : await import('../array-spread/entry.mjs')
  console.log(JSON.stringify({ trace, latest }))
} catch (reason) {
  if (reason !== 42) throw reason
  console.log(JSON.stringify({ trace, reason }))
}
