const trace = [], jobs = [], checkpoints = []
globalThis.observe = (value) => trace.push(value)
globalThis.pause = () => new Promise((resolve, reject) => jobs.push({ resolve, reject }))
const load = import('./entry.mjs')
let done = false
load.then(() => { done = true }, () => { done = true })
const take = process.argv[2] !== 'skip', reject = process.argv[2] === 'reject'
const sites = take ? [1, 2, 3] : [1, 3]
for (const [index, site] of sites.entries()) {
  for (let i = 0; i < 64 && jobs.length <= index && !done; ++i) await new Promise(setImmediate)
  if (jobs.length !== index + 1 || done) throw Error('Expected next active await')
  checkpoints.push([...trace])
  if (reject && site === 2) { jobs[index].reject('fixture'); break }
  jobs[index].resolve(site === 1 ? (take ? 2 : 4) : site === 2 ? 5 : 1)
}
try { console.log(JSON.stringify({ checkpoints, trace, latest: (await load).latest, awaits: jobs.length })) }
catch (reason) { console.log(JSON.stringify({ checkpoints, trace, reason, awaits: jobs.length })) }
