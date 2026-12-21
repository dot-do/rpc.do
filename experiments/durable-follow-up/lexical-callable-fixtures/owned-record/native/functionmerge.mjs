const observed = []
globalThis.observe = value => observed.push(value)
const { latest } = await import('../functionmerge/emitted/entry.mjs')
console.log(JSON.stringify({ observed, latest }))
