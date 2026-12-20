const observed = []
globalThis.observe = (value) => observed.push(value)
await import('./entry.js')
process.stdout.write(JSON.stringify(observed))
