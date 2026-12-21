if (process.argv[2] === 'typed') {
  const { explicitResult, sparseResult, missingResult, latest } = await import('../array-spread-defaults/emitted/entry.mjs')
  console.log(JSON.stringify({ explicitResult, sparseResult, missingResult, latest }))
} else {
  const trace = []
  globalThis.observe = n => trace.push(n)
  const { latest } = await import('../array-spread-defaults/entry.mjs')
  console.log(JSON.stringify({ trace, latest }))
}
