const mode = process.argv[2]
if (!['recover', 'reject'].includes(mode)) throw Error('Unknown fixture option')
const observed = [], handles = new Map()
globalThis.observe = (value) => observed.push(value)
globalThis.pending = (index) => new Promise((resolve, reject) => handles.set(index, { resolve, reject }))
const result = import('./pending-any/c.js').then(() => ({ status: 'ok' }), (error) => {
  if (!(error instanceof AggregateError)) throw error
  return { status: 'PromiseRejection', rejection: { name: error.name, errors: error.errors } }
})
for (let n = 0; handles.size < 2 && n < 100; n++) await new Promise((resolve) => setTimeout(resolve, 1))
if (handles.size !== 2) throw Error('Missing active fixtures')
handles.get(1).reject(7)
await new Promise((resolve) => setImmediate(resolve))
const beforeLast = [...observed]
if (mode === 'reject') handles.get(0).reject(42)
else handles.get(0).resolve(42)
process.stdout.write(JSON.stringify({ ...await result, beforeLast, observed }))
