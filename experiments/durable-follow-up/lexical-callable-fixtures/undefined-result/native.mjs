const trace = []
const data = value => value === undefined ? { kind: 'undefined' } : value
globalThis.observe = value => trace.push(data(value))
const exports = await import('./entry.mjs')
console.log(JSON.stringify({ trace, latest: data(exports.latest), eligible: exports.eligible, has: Object.hasOwn(exports, 'latest') }))
