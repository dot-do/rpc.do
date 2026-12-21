const mode = process.argv[2]
if (!['mixed', 'both'].includes(mode)) throw Error('Unknown fixture option')
const observed = [], handles = new Map()
globalThis.observe = (value) => observed.push(value)
globalThis.pending = (index) => new Promise((resolve, reject) => handles.set(index, { resolve, reject }))
const result = import('./pending-all-settled/c.js')
for (let n = 0; handles.size < 2 && n < 100; n++) await new Promise((resolve) => setTimeout(resolve, 1))
if (handles.size !== 2) throw Error('Missing active fixtures')
handles.get(1).reject(7)
await new Promise((resolve) => setImmediate(resolve))
const beforeLast = [...observed]
if (mode === 'both') handles.get(0).reject(42)
else handles.get(0).resolve(42)
await result
const resolvers = []
const aggregate = Promise.allSettled([0, 1].map((index) => new Promise((resolve, reject) => {
  resolvers[index] = { resolve, reject }
})))
resolvers[1].reject(7)
await Promise.resolve()
if (mode === 'both') resolvers[0].reject(42)
else resolvers[0].resolve(42)
process.stdout.write(JSON.stringify({ status: 'ok', beforeLast, observed, payload: await aggregate }))
