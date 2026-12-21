const trace = [], jobs = [], checkpoints = []
globalThis.observe = (value) => trace.push(value)
globalThis.pause = () => new Promise((resolve, reject) => jobs.push({ resolve, reject }))
const mode = process.argv[2], limit = mode === 'continue' ? 3 : 2
const load = mode === 'break' ? import('./entry.mjs') : import('./entry-continue.mjs')
let done = false
load.then(() => { done = true }, () => { done = true })
for (let occurrence = 1; occurrence <= limit; occurrence++) {
  for (let i = 0; i < 64 && jobs.length < occurrence && !done; ++i) await new Promise(setImmediate)
  if (jobs.length !== occurrence || done) throw Error('Expected loop occurrence')
  checkpoints.push([...trace])
  if (mode === 'reject' && occurrence === 2) { jobs[occurrence - 1].reject('fixture'); break }
  jobs[occurrence - 1].resolve([2, 1, 5][occurrence - 1])
}
try { console.log(JSON.stringify({ checkpoints, trace, latest: (await load).latest, awaits: jobs.length })) }
catch (reason) { console.log(JSON.stringify({ checkpoints, trace, reason, awaits: jobs.length })) }
