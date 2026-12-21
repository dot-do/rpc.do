const mode = process.argv[2], trace = []
globalThis.observe = value => trace.push(value)
try {
  let result
  if (mode === 'success') result = await import('../private/success.mjs')
  else if (mode === 'wrong-brand') result = await import('../private/wrong-brand.mjs')
  else if (mode === 'wrong-prototype') result = await import('../private/wrong-prototype.mjs')
  else if (mode === 'typed') result = await import('../private-typed/emitted/entry.mjs')
  else throw Error('Unknown native fixture')
  console.log(JSON.stringify({ trace, latest: result.latest }))
} catch (error) {
  console.log(JSON.stringify({ trace, error: error.name }))
}
