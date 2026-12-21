const mode = process.argv[2], trace = []
globalThis.observe = value => trace.push(value)
try {
  let result
  if (mode === 'success') result = await import('../integrity/success.mjs')
  else if (mode === 'new-own') result = await import('../integrity/new-own.mjs')
  else if (mode === 'inherited-set') result = await import('../integrity/inherited-set.mjs')
  else if (mode === 'define-new') result = await import('../integrity/define-new.mjs')
  else if (mode === 'freeze-write') result = await import('../integrity/freeze-write.mjs')
  else if (mode === 'freeze-redefine') result = await import('../integrity/freeze-redefine.mjs')
  else if (mode === 'seal-delete') result = await import('../integrity/seal-delete.mjs')
  else if (mode === 'readd') result = await import('../integrity/readd.mjs')
  else throw Error('Unknown native fixture')
  console.log(JSON.stringify({ trace, latest: result.latest }))
} catch (error) {
  console.log(JSON.stringify({ trace, error: error.name }))
}
