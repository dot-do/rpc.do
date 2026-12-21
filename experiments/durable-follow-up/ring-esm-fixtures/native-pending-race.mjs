const mode = process.argv[2]
if (!['reverse-ok', 'reverse-reject', 'forward-ok'].includes(mode)) throw Error('Unknown fixture option')
const observed = [], handles = new Map()
globalThis.observe = (value) => observed.push(value)
globalThis.pending = (index) => new Promise((resolve, reject) => handles.set(index, { resolve, reject }))
const rejection = 7
const result = import('./pending-race/c.js').then(() => ({ status: 'ok' }), (error) => {
  if (error !== rejection) throw error
  return { status: 'PromiseRejection', rejection: error }
})
for (let n = 0; handles.size < 2 && n < 100; n++) await new Promise((resolve) => setTimeout(resolve, 1))
if (handles.size !== 2) throw Error('Missing active fixtures')
const beforeDelivery = [...observed]
const first = mode === 'forward-ok' ? 0 : 1
if (mode === 'reverse-reject') handles.get(first).reject(rejection)
else handles.get(first).resolve(first ? 7 : 42)
const terminal = await result
const beforeLoser = [...observed]
handles.get(1 - first).resolve(first ? 42 : 7)
await new Promise((resolve) => setImmediate(resolve))
process.stdout.write(JSON.stringify({ ...terminal, beforeDelivery, beforeLoser, observed }))
