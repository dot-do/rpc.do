const mode = process.argv[2], trace = []
globalThis.observe = value => trace.push(value)
try {
  let result
  if (mode === 'success') result = await import('../super-method/success.mjs')
  else if (mode === 'detached') result = await import('../super-method/detached.mjs')
  else if (mode === 'typed') result = await import('../super-typed/emitted/entry.mjs')
  else throw Error('Unknown native fixture')
  console.log(JSON.stringify({ trace, latest: result.latest }))
} catch (error) {
  console.log(JSON.stringify({ trace, error: error.name }))
}
