const trace = []
globalThis.observe = (n) => trace.push(n)
await import('./entry.mjs')
process.stdout.write(JSON.stringify(trace))
