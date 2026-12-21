const cases = {
  'async-open-ok': () => import('./async-open-ok/c.js'),
  'async-open-reject': () => import('./async-open-reject/c.js'),
}
const trace = [], jobs = []
globalThis.observe = (n) => trace.push(n)
globalThis.pause = (n) => new Promise((resolve, reject) => jobs.push(() => n ? resolve() : reject('fixture')))
const fixture = process.argv[2]
if (!Object.hasOwn(cases, fixture)) throw Error('Unknown native fixture')
const result = cases[fixture]()
let settled = false
result.then(() => { settled = true }, () => { settled = true })
for (let i = 0; !jobs.length && !settled && i < 64; i++) await new Promise(setImmediate)
if (jobs.length !== 1 || settled) throw Error('Missing controlled initial await')
const paused = [...trace]
jobs[0]()
try { process.stdout.write(JSON.stringify({ paused, trace, latest: (await result).latest })) }
catch (reason) { process.stdout.write(JSON.stringify({ paused, trace, reason })) }
