const trace = []
globalThis.observe = value => trace.push(value)
const { latest } = await import('../own-keys/entry.mjs')
console.log(JSON.stringify({ trace, latest }))
