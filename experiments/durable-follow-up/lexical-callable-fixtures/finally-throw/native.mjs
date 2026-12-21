const trace = [], jobs = [], checkpoints = []
globalThis.observe = (value) => trace.push(value)
globalThis.pause = () => new Promise((resolve, reject) => jobs.push({ resolve, reject }))
const load = process.argv[3] === 'return' ? import('./entry-return.mjs') : process.argv[3] === 'recover' ? import('./entry-recover.mjs') : process.argv[3] === 'replace' ? import('./entry-replace.mjs') : import('./entry.mjs')
let done = false
load.then(() => { done = true }, () => { done = true })
const mode = process.argv[2]
for (const site of [1, 2]) {
  for (let i = 0; i < 64 && jobs.length < site && !done; ++i) await new Promise(setImmediate)
  if (jobs.length !== site || done) throw Error('Expected protected-body or cleanup suspension')
  checkpoints.push([...trace])
  const name = site === 1 ? 'body' : 'cleanup'
  if (mode === name || mode === 'both') jobs[site - 1].reject(name)
  else jobs[site - 1].resolve(site === 1 ? 4 : 2)
}
try { console.log(JSON.stringify({ checkpoints, trace, latest: (await load).latest, awaits: jobs.length })) }
catch (reason) { console.log(JSON.stringify({ checkpoints, trace, reason, awaits: jobs.length })) }
