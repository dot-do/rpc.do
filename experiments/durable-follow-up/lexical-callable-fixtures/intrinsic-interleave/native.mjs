const trace = []
globalThis.observe = value => trace.push(value)
await import('./entry.mjs')
console.log(JSON.stringify(trace))
