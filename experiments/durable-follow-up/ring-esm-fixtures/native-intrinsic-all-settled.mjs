const choices = {
  'settled-mixed': () => import('./settled-mixed/c.js'),
  'settled-both': () => import('./settled-both/c.js'),
}
const fixture = process.argv[2], observed = []
if (!Object.hasOwn(choices, fixture)) throw Error('Unknown control')
globalThis.observe = (value) => observed.push(value)
await choices[fixture]()
const payload = fixture === 'settled-mixed' ?
  await Promise.allSettled([Promise.reject(42), Promise.resolve(7)]) :
  await Promise.allSettled([Promise.reject(42), Promise.reject(7)])
process.stdout.write(JSON.stringify({ status: 'ok', observed, payload }))
