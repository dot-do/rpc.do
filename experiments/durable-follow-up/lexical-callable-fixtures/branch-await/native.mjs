const trace = [], jobs = []
globalThis.observe = (value) => trace.push(value)
globalThis.pause = () => new Promise((resolve, reject) => jobs.push({ resolve, reject }))
const load = import('./entry.mjs')
let done = false
load.then(() => { done = true }, () => { done = true })
const checkpoints = []
for (let i = 0; i < 64 && jobs.length < 1; ++i) await new Promise(setImmediate)
if (jobs.length !== 1 || done) throw Error('Expected initial await')
checkpoints.push([...trace])
const take = process.argv[2] !== 'skip'
jobs[0].resolve(take ? 2 : 4)
if (take) {
  for (let i = 0; i < 64 && jobs.length < 2; ++i) await new Promise(setImmediate)
  if (jobs.length !== 2 || done) throw Error('Expected guarded await')
  checkpoints.push([...trace])
  if (process.argv[2] === 'reject') jobs[1].reject('fixture')
  else jobs[1].resolve(5)
}
try { console.log(JSON.stringify({ checkpoints, trace, latest: (await load).latest, awaits: jobs.length })) }
catch (reason) { console.log(JSON.stringify({ checkpoints, trace, reason, awaits: jobs.length })) }
