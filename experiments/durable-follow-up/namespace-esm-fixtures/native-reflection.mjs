const trace = []
globalThis.observe = (n) => trace.push(n)
if (process.argv[2] === 'tdz') {
  let status = 'ok'
  try { await import('./reflection-tdz/entry.mjs') }
  catch (error) {
    if (!(error instanceof ReferenceError)) throw error
    status = error.name
  }
  process.stdout.write(JSON.stringify({ status, trace }))
  process.exit()
}
await import('./reflection/entry.mjs')
process.stdout.write(JSON.stringify(trace))
