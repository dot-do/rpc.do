const observed = [], handles = []
globalThis.observe = (value) => observed.push(value)
globalThis.pending = (index) => new Promise((resolve) => handles.push({ index, resolve }))
const result = import('./pending-groups/c.js')
for (let n = 0; handles.length < 4 && n < 100; n++) await new Promise((resolve) => setTimeout(resolve, 1))
if (handles.map(({ index }) => index).join(',') !== '0,1,0,1') throw Error('Expected both groups to be activated')
const before = [...observed]
handles[3].resolve(13)
handles[2].resolve(99)
await new Promise((resolve) => setImmediate(resolve))
const afterB = [...observed]
handles[1].resolve(7)
await new Promise((resolve) => setImmediate(resolve))
const halfA = [...observed]
handles[0].resolve(42)
const { latest } = await result
process.stdout.write(JSON.stringify({ before, afterB, halfA, observed, latest }))
