const trace = []
globalThis.observe = (value) => trace.push(value)
const { answer } = await import('./entry.mjs')
console.log(JSON.stringify({ trace, answer }))
