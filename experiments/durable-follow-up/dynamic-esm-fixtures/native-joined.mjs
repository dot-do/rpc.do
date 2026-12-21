const trace = [], jobs = []
globalThis.observe = (n) => trace.push(n)
globalThis.pause = () => new Promise((resolve, reject) => jobs.push({ resolve, reject }))
let done = false
const loader = process.argv[3] === 'branches' ? () => import('./two-importers/entry.mjs') : () => import('./joined/entry.mjs')
const run = loader().then(() => { done = true })
for (let i = 0; !jobs.length && !done && i < 64; i++) await new Promise(setImmediate)
if (jobs.length !== 1 || done) throw Error('Expected one still-pending evaluation')
const pending = [...trace]
jobs[0][process.argv[2] === 'reject' ? 'reject' : 'resolve'](new ReferenceError('fixture'))
await run
process.stdout.write(JSON.stringify({ pending, trace }))
