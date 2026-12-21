const controls = {
  all: () => import('./pending-three-all/c.js'),
  any: () => import('./pending-three-any/c.js'),
}
const mode = process.argv[2], observed = [], handles = []
if (!Object.hasOwn(controls, mode)) throw Error('Unknown test control')
globalThis.observe = (value) => observed.push(value)
globalThis.pending = (i) => new Promise((resolve, reject) => { handles[i] = { resolve, reject } })
const result = controls[mode]().then(() => ({ status: 'ok' }), (error) => {
  if (mode !== 'any' || !(error instanceof AggregateError)) throw error
  return { status: 'PromiseRejection', rejection: { name: error.name, errors: error.errors } }
})
for (let n = 0; handles.length < 3 && n < 100; n++) await new Promise((resolve) => setTimeout(resolve, 1))
if (handles.length !== 3) throw Error('Missing active fixtures')
const values = [42, 7, 13], before = []
for (const i of [2, 0, 1]) {
  before.push([...observed])
  handles[i][mode === 'all' ? 'resolve' : 'reject'](values[i])
  await new Promise((resolve) => setImmediate(resolve))
}
const terminal = await result
let payload
if (mode === 'all') {
  const resolvers = []
  const aggregate = Promise.all(values.map((_, index) => new Promise((resolve) => { resolvers[index] = resolve })))
  for (const i of [2, 0, 1]) { resolvers[i](values[i]); await Promise.resolve() }
  payload = await aggregate
}
process.stdout.write(JSON.stringify({ ...terminal, observed, before, payload }))
