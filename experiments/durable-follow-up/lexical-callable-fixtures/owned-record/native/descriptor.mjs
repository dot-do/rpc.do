const fixture = process.argv[2], trace = []
globalThis.observe = value => trace.push(value === undefined ? { kind: 'undefined' } : value)
try {
  let result
  if (fixture === 'success') result = await import('../descriptor/success.mjs')
  else if (fixture === 'redefine') result = await import('../descriptor/redefine.mjs')
  else if (fixture === 'write') result = await import('../descriptor/write.mjs')
  else if (fixture === 'delete') result = await import('../descriptor/delete.mjs')
  else if (fixture === 'enumerable') result = await import('../descriptor/enumerable.mjs')
  else throw Error('Unknown native fixture')
  console.log(JSON.stringify({ trace, latest: result.latest }))
} catch (error) {
  console.log(JSON.stringify({ trace, error: error.name }))
}
