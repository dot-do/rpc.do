const choices = {
  'all-ok': () => import('./all-ok/c.js'),
  'all-early': () => import('./all-early/c.js'),
  'all-late': () => import('./all-late/c.js'),
}
const fixture = process.argv[2], observed = []
if (!Object.hasOwn(choices, fixture)) throw Error('Unknown control')
globalThis.observe = (value) => observed.push(value)
let status = 'ok', rejection, payload
try {
  await choices[fixture]()
  payload = await Promise.all([Promise.resolve(42), Promise.resolve(7)])
} catch (error) {
  if (error !== (fixture === 'all-early' ? 42 : 7)) throw error
  rejection = error
  status = 'PromiseRejection'
}
process.stdout.write(JSON.stringify({ status, observed, rejection, payload }))
