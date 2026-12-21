const trace = []
globalThis.observe = value => trace.push(value)
const { latest } = await import('./entry.mjs')
console.log(JSON.stringify({ latest, trace }))
