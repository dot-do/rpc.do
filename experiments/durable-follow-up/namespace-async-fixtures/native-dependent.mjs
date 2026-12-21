const trace = [], pending = []
globalThis.observe = (n) => trace.push(n)
globalThis.pause = () => new Promise((resolve, reject) => pending.push({ resolve, reject }))
let settled = false
const entry = import('./dependent/entry.mjs')
entry.then(() => { settled = true }, () => { settled = true })
for (let i = 0; !pending.length && !settled && i < 64; i++) await new Promise(setImmediate)
if (pending.length !== 1 || settled) throw Error('Expected prerequisite alone to suspend')
const checkpoints = [[...trace]]
const fixture = process.argv[2]
pending[0][fixture === 'reject-first' ? 'reject' : 'resolve']('fixture')
await new Promise(setImmediate)
if (fixture === 'reject-first') {
  if (pending.length !== 1 || !settled) throw Error('Dependent started after rejection')
} else {
  if (pending.length !== 2 || settled) throw Error('Dependent did not become separately pending')
  checkpoints.push([...trace])
  pending[1][fixture === 'reject-second' ? 'reject' : 'resolve']('fixture')
}
try { process.stdout.write(JSON.stringify({ checkpoints, trace, latest: (await entry)['latest-price'] })) }
catch (reason) { process.stdout.write(JSON.stringify({ checkpoints, trace, reason })) }
