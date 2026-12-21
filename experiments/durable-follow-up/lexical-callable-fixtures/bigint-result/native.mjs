const trace = []
const data = value => typeof value === 'bigint' ? { kind: 'bigint', value: String(value) } : value
globalThis.observe = value => trace.push(data(value))
const { latest, eligible } = await import('./entry.mjs')
console.log(JSON.stringify({ trace, latest: data(latest), eligible }))
