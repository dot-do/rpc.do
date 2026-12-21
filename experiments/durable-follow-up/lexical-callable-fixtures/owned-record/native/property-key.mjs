const trace = []
globalThis.observe = value => trace.push(value)
const { latest } = await import('../property-key/entry.mjs')
console.log(JSON.stringify({ trace, latest }))
