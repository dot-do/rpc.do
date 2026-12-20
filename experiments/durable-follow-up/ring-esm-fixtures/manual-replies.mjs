// Authored local comparator only. Never imports a path supplied by source/input.
const mode = process.argv[2]
if (!['reverse', 'reverse-reject'].includes(mode)) throw Error('Unknown control')
const observed = [], held = []
const rejectFixture = new Error('fixture rejection')
globalThis.observe = (value) => observed.push(value)
globalThis.pause = () => new Promise((resolve, reject) => held.push({ resolve, reject }))
const outcome = import('./rosette-two-parallel/c.js').then(() => 'ok', (error) => {
  if (error !== rejectFixture) throw error
  return 'FixtureRejection'
})
for (let attempt = 0; held.length < 2 && attempt < 100; attempt++) {
  await new Promise((resolve) => setTimeout(resolve, 1))
}
if (held.length !== 2) throw Error('Expected two active await owners')
held[1].resolve()
await new Promise((resolve) => setImmediate(resolve))
if (mode === 'reverse') held[0].resolve()
else held[0].reject(rejectFixture)
const status = await outcome
process.stdout.write(JSON.stringify({ status, observed }))
