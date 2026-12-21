const cases = {
  'async-open-sibling-ok': () => import('./async-open-sibling-ok/c.js'),
  'async-open-sibling-reject': () => import('./async-open-sibling-reject/c.js'),
  'async-open-two-ok': () => import('./async-open-two-ok/c.js'),
  'async-open-two-tailreject': () => import('./async-open-two-tailreject/c.js'),
  'async-open-two-rootreject': () => import('./async-open-two-rootreject/c.js'),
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
const concurrent = fixture.includes('-sibling-')
if (jobs.length !== (concurrent ? 2 : 1) || settled) throw Error('Missing controlled initial awaits')
const paused = [...trace], waits = [paused]
if (concurrent && process.argv[3] === 'reverse') jobs.reverse()
jobs.shift()()
if (concurrent) {
  await new Promise(setImmediate)
  waits.push([...trace])
  jobs.shift()()
  await new Promise(setImmediate)
}
if (fixture.includes('-two-') && !fixture.endsWith('tailreject')) {
  for (let i = 0; !jobs.length && !settled && i < 64; i++) await new Promise(setImmediate)
  if (jobs.length !== 1 || settled) throw Error('Missing controlled second await')
  waits.push([...trace])
  jobs.shift()()
}
const snapshots = concurrent || fixture.includes('-two-') ? { waits } : { paused }
try { process.stdout.write(JSON.stringify({ ...snapshots, trace, latest: (await result).latest })) }
catch (reason) { process.stdout.write(JSON.stringify({ ...snapshots, trace, reason })) }
