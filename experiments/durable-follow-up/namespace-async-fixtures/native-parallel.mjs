const trace = [], pending = []
globalThis.observe = (n) => trace.push(n)
globalThis.pause = () => new Promise((resolve, reject) => pending.push({ resolve, reject }))
let settled = false
const entry = process.argv[3] === 'manifest' ? import('./manifest/entry.mjs') : import('./parallel/entry.mjs')
entry.then(() => { settled = true }, () => { settled = true })
for (let i = 0; pending.length < 2 && !settled && i < 64; i++) await new Promise(setImmediate)
if (pending.length !== 2 || settled) throw Error('Expected two independently suspended producers')
const fixture = process.argv[2], checkpoints = []
for (const owner of fixture === 'reverse' ? [1, 0] : [0, 1]) {
  checkpoints.push([...trace])
  pending[owner][fixture === 'reject' && owner === 0 ? 'reject' : 'resolve']('fixture')
  await new Promise(setImmediate)
}
try { process.stdout.write(JSON.stringify({ checkpoints, trace, latest: (await entry)['latest-price'] })) }
catch (reason) { process.stdout.write(JSON.stringify({ checkpoints, trace, reason })) }
