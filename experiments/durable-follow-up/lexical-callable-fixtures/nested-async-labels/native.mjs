const trace = [], jobs = [], checkpoints = []
globalThis.observe = (value) => trace.push(value)
globalThis.pause = () => new Promise((resolve, reject) => jobs.push({ resolve, reject }))
const mode = process.argv[2]
const load = import('./entry.mjs')
let done = false
load.then(() => { done = true }, () => { done = true })
const values = mode === 'exhaust' ? [5, 1, 5, 1, 5, 1, 5, 1] : [1, 3, 5, 4, 3, 6]
for (let index = 0; index < values.length; index++) {
  for (let i = 0; i < 64 && jobs.length <= index && !done; ++i) await new Promise(setImmediate)
  if (jobs.length !== index + 1 || done) throw Error('Expected loop body or cleanup')
  checkpoints.push([...trace])
  if (mode === 'body-reject' && index === 4) jobs[index].reject('body')
  else if (mode === 'cleanup-reject' && index === 5) jobs[index].reject('cleanup')
  else jobs[index].resolve(values[index])
}
try { console.log(JSON.stringify({ checkpoints, trace, latest: (await load).latest, awaits: jobs.length })) }
catch (reason) { console.log(JSON.stringify({ checkpoints, trace, reason, awaits: jobs.length })) }
