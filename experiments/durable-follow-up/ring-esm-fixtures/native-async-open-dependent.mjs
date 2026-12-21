const trace = [], pending = []
globalThis.observe = (n) => trace.push(n)
globalThis.pause = () => new Promise((resolve, reject) => pending.push({ resolve, reject }))
const evaluation = import('./async-open-dependent/c.js')
evaluation.catch(() => {}) // Native-only observation; not host reporting semantics.
for (let i = 0; pending.length < 2 && i < 64; i++) await new Promise(setImmediate)
if (pending.length !== 2) throw Error('Expected exactly two initially pending bodies')
const outcome = process.argv[2]
const prefixes = []
const order = outcome === 'tailfirst' ? [0, 1, 2] : outcome === 'reject' ? [1, 0] : [1, 2, 0]
for (const n of order) {
  prefixes.push({ pending: pending.map((item, index) => item ? index : null).filter((index) => index !== null), trace: [...trace] })
  if (!pending[n]) throw Error('Await not yet ready')
  const action = outcome === 'reject' && n === 1 ? 'reject' : 'resolve'
  pending[n][action]('fixture')
  pending[n] = null
  await new Promise(setImmediate)
}
try { process.stdout.write(JSON.stringify({ prefixes, trace, latest: (await evaluation).latest })) }
catch (reason) { process.stdout.write(JSON.stringify({ prefixes, trace, reason })) }
