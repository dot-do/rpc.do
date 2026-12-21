const trace = [], jobs = [], checkpoints = []
globalThis.observe = (value) => trace.push(value)
globalThis.pause = () => new Promise((resolve, reject) => jobs.push({ resolve, reject }))
const mode = process.argv[2]
const load = mode === 'continue' ? import('./entry-continue.mjs') : import('./entry.mjs')
let done = false
load.then(() => { done = true }, () => { done = true })
const values = [2, 3, 1, 4, 5, 6]
for (let index = 0; index < (mode === 'continue' ? 6 : 4); index++) {
  for (let i = 0; i < 64 && jobs.length <= index && !done; ++i) await new Promise(setImmediate)
  if (jobs.length !== index + 1 || done) throw Error('Expected loop body or cleanup')
  checkpoints.push([...trace])
  if (mode === 'body-reject' && index === 2) jobs[index].reject('body')
  else if (mode === 'cleanup-reject' && index === 3) jobs[index].reject('cleanup')
  else jobs[index].resolve(values[index])
}
try { console.log(JSON.stringify({ checkpoints, trace, latest: (await load).latest, awaits: jobs.length })) }
catch (reason) { console.log(JSON.stringify({ checkpoints, trace, reason, awaits: jobs.length })) }
