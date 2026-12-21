const trace = [], jobs = []
globalThis.observe = (n) => trace.push(n)
globalThis.pause = () => new Promise((resolve, reject) => jobs.push({ resolve, reject }))
let done = false
const variant = process.argv[3]
const load = variant === 'fanout' ? import('./fanout/entry.mjs') :
  variant === 'reverse' ? import('./fanout/reverse.mjs') : variant === 'typed' ? import('./typed/entry.mjs') : variant === 'json' ? import('./json/entry.mjs') : variant === 'callable' ? import('./callable/entry.mjs') : import('./entry.mjs')
load.then(() => { done = true }, () => { done = true })
for (let i = 0; jobs.length === 0 && !done && i < 64; i++) await new Promise(setImmediate)
if (jobs.length !== 1 || done) throw Error('Expected one owned pending producer')
const pending = [...trace]
jobs[0][process.argv[2] === 'reject' ? 'reject' : 'resolve']('fixture')
try {
  const namespace = await load
  process.stdout.write(JSON.stringify({ pending, trace, latest: ['typed', 'json', 'callable'].includes(variant) ? namespace['latest-price'] : namespace.latest }))
}
catch (reason) { process.stdout.write(JSON.stringify({ pending, trace, reason })) }
