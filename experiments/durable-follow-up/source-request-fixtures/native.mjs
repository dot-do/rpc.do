const seen = []
globalThis.observe = (value) => seen.push(value)
await import('./entry.mjs')
process.stdout.write(JSON.stringify(seen))
