const observed = [], handles = []
let supervised
globalThis.observe = (value) => observed.push(value)
globalThis.pending = (index) => new Promise((resolve, reject) => handles.push({ index, resolve, reject }))
// Native-only supervision keeps host unhandled-rejection policy outside
// the comparison. It does not replace, resolve or consume the awaited B.
globalThis.supervise = (promise) => { promise.catch((reason) => { supervised = reason }) }
const result = import('./pending-groups-supervised/c.js').then(
  () => { throw Error('Expected module rejection') },
  (reason) => ({ status: 'PromiseRejection', rejection: reason }),
)
for (let n = 0; handles.length < 4 && n < 100; n++) await new Promise((resolve) => setTimeout(resolve, 1))
if (handles.map(({ index }) => index).join(',') !== '0,1,0,1') throw Error('Expected both active groups')
const before = [...observed]
handles[3].reject(13)
handles[2].resolve(99)
await new Promise((resolve) => setImmediate(resolve))
const afterB = [...observed]
if (supervised !== 13) throw Error('Expected independent observation of B rejection')
handles[1].resolve(7)
await new Promise((resolve) => setImmediate(resolve))
const halfA = [...observed]
handles[0].resolve(42)
process.stdout.write(JSON.stringify({ ...await result, before, afterB, halfA, observed }))
