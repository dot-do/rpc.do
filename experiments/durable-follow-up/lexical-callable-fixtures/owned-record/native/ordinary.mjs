const observed = []
globalThis.observe = value => observed.push(value)
const { latest } = await import('../ordinary/entry.mjs')
console.log(JSON.stringify({ observed, latest }))
