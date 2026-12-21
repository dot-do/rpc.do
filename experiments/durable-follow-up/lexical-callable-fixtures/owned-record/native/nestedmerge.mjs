const observed = []
globalThis.observe = value => observed.push(value === undefined ? { kind: 'undefined' } : value)
const { latest } = await import('../nestedmerge/emitted/entry.mjs')
console.log(JSON.stringify({ observed, latest }))
