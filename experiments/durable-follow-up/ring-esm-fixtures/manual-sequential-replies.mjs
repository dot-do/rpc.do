// Trusted local native control; the only imported module is fixed here.
const mode = process.argv[2]
if (!['success', 'reject'].includes(mode)) throw Error('Unknown control')
const recorded = [], held = []
const rejection = new Error('fixture rejection')
globalThis.observe = (value) => recorded.push(value)
globalThis.pause = () => new Promise((resolve, reject) => held.push({ resolve, reject }))
const result = import('./rosette-sequential/c.js').then(() => 'ok', (error) => {
  if (error !== rejection) throw error
  return 'FixtureRejection'
})
async function until(count) {
  for (let i = 0; held.length < count && i < 100; i++) {
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
  if (held.length !== count) throw Error('Unexpected owned await occurrence')
}
await until(1)
const firstPending = [...recorded]
held[0].resolve()
await until(2)
const secondPending = [...recorded]
if (mode === 'success') held[1].resolve()
else held[1].reject(rejection)
const status = await result
process.stdout.write(JSON.stringify({ status, observed: recorded, firstPending, secondPending }))
