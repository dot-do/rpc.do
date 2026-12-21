const trace = [], jobs = [], checkpoints = []
globalThis.observe = (value) => trace.push(value)
globalThis.pause = () => new Promise((resolve, reject) => jobs.push({ resolve, reject }))
const mode = process.argv[2]
const load = mode === 'return' ? import('./entry-return.mjs') :
  mode === 'override' ? import('./entry-override.mjs') : import('./entry.mjs')
let done = false
load.then(() => { done = true }, () => { done = true })
const sites = mode === 'return' ? [1, 3] : [1, 2, 3]
for (const [index, site] of sites.entries()) {
  for (let i = 0; i < 64 && jobs.length <= index && !done; ++i) await new Promise(setImmediate)
  if (jobs.length !== index + 1 || done) throw Error('Expected next own await and unpublished entry')
  checkpoints.push([...trace])
  if (mode === 'fixture' && site === 1) jobs[index].reject(7)
  else if ((mode === 'catch-reject' || mode === 'override') && site === 2) jobs[index].reject('catch-await')
  else if (mode === 'cleanup-reject' && site === 3) jobs[index].reject('cleanup-await')
  else jobs[index].resolve([4, 2, 5][site - 1])
}
try { console.log(JSON.stringify({ checkpoints, trace, latest: (await load).latest, awaits: jobs.length })) }
catch (reason) { console.log(JSON.stringify({ checkpoints, trace, reason, awaits: jobs.length })) }
