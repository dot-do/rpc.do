const choices = {
  'any-first': () => import('./any-first/c.js'),
  'any-second': () => import('./any-second/c.js'),
  'any-reject': () => import('./any-reject/c.js'),
}
const fixture = process.argv[2], observed = []
if (!Object.hasOwn(choices, fixture)) throw Error('Unknown control')
globalThis.observe = (value) => observed.push(value)
let status = 'ok', rejection, payload
try {
  await choices[fixture]()
  payload = fixture === 'any-first' ? await Promise.any([Promise.resolve(42), Promise.reject(7)]) :
    await Promise.any([Promise.reject(42), Promise.resolve(7)])
} catch (e) {
  if (!(e instanceof AggregateError) || fixture !== 'any-reject') throw e
  status = 'PromiseRejection'
  rejection = { name: e.name, errors: e.errors }
}
process.stdout.write(JSON.stringify({ status, observed, rejection, payload }))
