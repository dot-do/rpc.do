const fixtures = {
  resolve: () => import('./resolve/c.js'),
  reject: () => import('./reject/c.js'),
}
const selected = process.argv[2]
if (selected !== 'resolve' && selected !== 'reject') throw Error('Unknown fixture')
const observed = []
const rejection = new Error('fixture rejection')
globalThis.observe = (value) => observed.push(value)
globalThis.pause = (ok) => ok === 1 ? Promise.resolve() : Promise.reject(rejection)
let status = 'ok'
try {
  await fixtures[selected]()
} catch (err) {
  if (err !== rejection) throw err
  status = 'FixtureRejection'
}
await new Promise((resolve) => setImmediate(resolve));

process.stdout.write(JSON.stringify({ status, observed }))
