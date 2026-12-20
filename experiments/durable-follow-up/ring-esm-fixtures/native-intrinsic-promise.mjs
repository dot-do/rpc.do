const fixture = process.argv[2]
const choices = {
  'promise-ok': () => import('./promise-ok/c.js'),
  'promise-reject': () => import('./promise-reject/c.js'),
}
if (!Object.hasOwn(choices, fixture)) throw Error('Unknown control')
const observed = []
globalThis.observe = (value) => observed.push(value)
let status = 'ok', rejection
try { await choices[fixture]() }
catch (error) {
  if (error !== 42) throw error
  rejection = error
  status = 'PromiseRejection'
}
process.stdout.write(JSON.stringify({ status, observed, rejection }))
