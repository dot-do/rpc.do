const trace = [], jobs = [], checkpoints = []
globalThis.observe = (value) => trace.push(value)
globalThis.pause = () => new Promise((resolve, reject) => jobs.push({ resolve, reject }))
const mode = process.argv[2]
const load = mode === 'return' ? import('./entry-return.mjs') : mode === 'override' ?
  import('./entry-override.mjs') : import('./entry.mjs')
let done = false
load.then(() => { done = true }, () => { done = true })
const sites = ['return', 'override'].includes(mode) ? [1, 2] : [1, 2, 3]
for (const [index, site] of sites.entries()) {
  for (let i = 0; i < 64 && jobs.length <= index && !done; ++i) await new Promise(setImmediate)
  if (jobs.length !== index + 1 || done) throw Error('Expected next nested scope')
  checkpoints.push([...trace])
  if (mode === 'cleanup-reject' && site === 2) jobs[index].reject(11)
  else if (mode === 'body-reject' && site === 1) jobs[index].reject(13)
  else if (mode === 'catch-reject' && site === 3) jobs[index].reject('outer-await')
  else jobs[index].resolve([4, 5, 2][site - 1])
}
try { console.log(JSON.stringify({ checkpoints, trace, latest: (await load).latest, awaits: jobs.length })) }
catch (reason) { console.log(JSON.stringify({ checkpoints, trace, reason, awaits: jobs.length })) }
