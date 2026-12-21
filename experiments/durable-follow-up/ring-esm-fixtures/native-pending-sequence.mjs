const observed = [], handles = []
globalThis.observe = (value) => observed.push(value)
globalThis.pending = (index) => new Promise((resolve) => handles.push({ index, resolve }))
const result = import('./pending-sequence/c.js')
async function until(count) {
  for (let n = 0; handles.length < count && n < 100; n++) await new Promise((resolve) => setTimeout(resolve, 1))
  if (handles.length !== count) throw Error('Unexpected number of active fixtures')
}
await until(2)
const before = [...observed]
handles[1].resolve(7)
await until(4)
const between = [...observed]
if (handles.map(({ index }) => index).join(',') !== '0,1,0,1') throw Error('Unexpected fixture indexes')
handles[0].resolve(42) // late loser of first aggregate
await new Promise((resolve) => setImmediate(resolve))
const afterLoser = [...observed]
handles[3].resolve(13)
await new Promise((resolve) => setImmediate(resolve))
const halfSecond = [...observed]
handles[2].resolve(99)
const exports = await result
process.stdout.write(JSON.stringify({ before, between, afterLoser, halfSecond, observed, latest: exports.latest }))
