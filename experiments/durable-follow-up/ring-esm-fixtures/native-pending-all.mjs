const mode = process.argv[2]
if (!['success', 'reject'].includes(mode)) throw Error('Unknown fixture option')
const observed = [], handles = new Map()
globalThis.observe = (value) => observed.push(value)
globalThis.pending = (index) => new Promise((resolve, reject) => handles.set(index, { resolve, reject }))
const result = import('./pending-all/c.js').then(() => ({ status: 'ok' }), (error) => {
  if (error !== 7 || mode !== 'reject') throw error
  return { status: 'PromiseRejection', rejection: error }
})
for (let n = 0; handles.size < 2 && n < 100; n++) await new Promise((resolve) => setTimeout(resolve, 1))
if (handles.size !== 2) throw Error('Missing active fixtures')
if (mode === 'reject') handles.get(1).reject(7)
else handles.get(1).resolve(7)
await new Promise((resolve) => setImmediate(resolve))
const beforeLast = [...observed]
handles.get(0).resolve(42)
const terminal = await result
await new Promise((resolve) => setImmediate(resolve))
let payload
if (mode === 'success') {
  const resolvers = []
  const aggregate = Promise.all([0, 1].map((index) => new Promise((resolve) => { resolvers[index] = resolve })))
  resolvers[1](7)
  await Promise.resolve()
  resolvers[0](42)
  payload = await aggregate
}
process.stdout.write(JSON.stringify({ ...terminal, beforeLast, observed, payload }))
