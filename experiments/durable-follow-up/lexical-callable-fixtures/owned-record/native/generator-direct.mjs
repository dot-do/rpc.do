const trace = []
globalThis.observe = value => trace.push(value === undefined ? {kind:'undefined'} : value)
const {latest} = await import('../generator-direct/entry.mjs')
console.log(JSON.stringify({trace,latest}))
