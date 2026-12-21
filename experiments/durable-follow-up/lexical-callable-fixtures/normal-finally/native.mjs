const trace = []
globalThis.observe = value => trace.push(value)
try {
  const { latest } = await import(process.argv[2] === 'uncaught' ? './uncaught.mjs' : './entry.mjs')
  console.log(JSON.stringify({ latest, trace }))
} catch (e) {
  console.log(JSON.stringify({ error: e.name ?? e, trace }))
}
