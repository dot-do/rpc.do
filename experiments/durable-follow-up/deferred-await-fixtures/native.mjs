const fixtures = {
  own: () => import('./own/entry.mjs'),
  dependency: () => import('./dependency/entry.mjs'),
  reject: () => import('./reject/entry.mjs'),
}
const selected = process.argv[2]
if (!Object.hasOwn(fixtures, selected)) throw Error('Unknown native fixture')
const observed = []
const rejection = Error('fixture rejection')
globalThis.observe = (value) => observed.push(value)
globalThis.pause = (ok) => ok === 1 ? Promise.resolve() : Promise.reject(rejection)
let status = 'ok'
try { await fixtures[selected]() }
catch (error) {
  if (error !== rejection) throw error
  status = 'FixtureRejection'
}
process.stdout.write(JSON.stringify({ status, observed }))
