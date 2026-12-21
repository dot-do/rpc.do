const trace = [], jobs = [], checkpoints = []
globalThis.observe = (value) => trace.push(value)
globalThis.pause = () => new Promise((resolve, reject) => jobs.push({ resolve, reject }))
const bound = Number(process.argv[2]), stop = Number(process.argv[3])
const load = bound === 2 ? import('./entry-two.mjs') : import('./entry.mjs')
let done = false
load.then(() => { done = true }, () => { done = true })
for (let occurrence = 1; occurrence <= bound; occurrence++) {
  for (let i = 0; i < 64 && jobs.length < occurrence && !done; ++i) await new Promise(setImmediate)
  if (jobs.length !== occurrence || done) throw Error('Expected loop occurrence')
  checkpoints.push([...trace])
  if (stop === occurrence) { jobs[occurrence - 1].reject('fixture'); break }
  jobs[occurrence - 1].resolve([2, 5, 1][occurrence - 1])
}
try { console.log(JSON.stringify({ checkpoints, trace, latest: (await load).latest, awaits: jobs.length })) }
catch (reason) { console.log(JSON.stringify({ checkpoints, trace, reason, awaits: jobs.length })) }
