const choices = {
  'race-ok': () => import('./race-ok/c.js'),
  'race-reject': () => import('./race-reject/c.js'),
}
const fixture = process.argv[2], observed = []
if (!Object.hasOwn(choices, fixture)) throw Error('Unknown control')
globalThis.observe = (value) => observed.push(value)
let status = 'ok', rejection, payload
try {
  await choices[fixture]()
  payload = await Promise.race([Promise.resolve(42), Promise.reject(7)])
} catch (error) {
  if (error !== 42 || fixture !== 'race-reject') throw error
  rejection = error
  status = 'PromiseRejection'
}
process.stdout.write(JSON.stringify({ status, observed, rejection, payload }))
