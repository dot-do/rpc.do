const trace = []
globalThis.observe = value => trace.push(value)
const { latest, eligible } = await import('./entry.mjs')
console.log(JSON.stringify({ trace, latest, eligible }))
