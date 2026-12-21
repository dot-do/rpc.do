const trace = []
globalThis.observe = value => trace.push(value === undefined ? { kind: 'undefined' } : value)
const {latest} = await import('../array-binding/entry.mjs')
console.log(JSON.stringify({trace,latest}))
