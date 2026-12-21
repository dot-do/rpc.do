const trace = [], jobs = [], checkpoints = []
globalThis.observe = (value) => trace.push(value)
globalThis.pause = () => new Promise((resolve, reject) => jobs.push({ resolve, reject }))
const mode = process.argv[2]
const load = mode === 'return' ? import('./entry-return.mjs') : import('./entry.mjs')
let done = false
load.then(() => { done = true }, () => { done = true })
const targets = mode === 'return' ? [1] : [1, 2]
for (const site of targets) {
  for (let i = 0; i < 64 && jobs.length < site && !done; ++i) await new Promise(setImmediate)
  if (jobs.length !== site || done) throw Error('Expected active owned await')
  checkpoints.push([...trace])
  if (site === 1 && mode === 'fixture') jobs[site - 1].reject(7)
  else if (site === 2 && mode === 'reject') jobs[site - 1].reject('catch-await')
  else jobs[site - 1].resolve(site === 1 ? 4 : 2)
}
try { console.log(JSON.stringify({ checkpoints, trace, latest: (await load).latest, awaits: jobs.length })) }
catch (reason) { console.log(JSON.stringify({ checkpoints, trace, reason, awaits: jobs.length })) }
