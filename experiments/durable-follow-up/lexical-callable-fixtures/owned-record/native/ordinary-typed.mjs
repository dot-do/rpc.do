const observed = []
globalThis.observe = value => observed.push(value)
const { latest } = await import('../ordinary-typed/emitted/entry.mjs')
console.log(JSON.stringify({ observed, latest }))
