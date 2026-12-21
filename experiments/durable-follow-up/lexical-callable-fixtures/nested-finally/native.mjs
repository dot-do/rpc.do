const trace = [], jobs = [], checkpoints = []
globalThis.observe = (value) => trace.push(value)
globalThis.pause = () => new Promise((resolve, reject) => jobs.push({ resolve, reject }))
const mode = process.argv[2]
const load = mode === 'return' ? import('./entry-return.mjs') : import('./entry.mjs')
let done = false
load.then(() => { done = true }, () => { done = true })
for (const site of [1, 2, 3]) {
  for (let i = 0; i < 64 && jobs.length < site && !done; ++i) await new Promise(setImmediate)
  if (jobs.length !== site || done) throw Error('Expected next unwinding await')
  checkpoints.push([...trace])
  if (['inner-reject', 'both'].includes(mode) && site === 2) jobs[site - 1].reject(11)
  else if (['outer-reject', 'both'].includes(mode) && site === 3) jobs[site - 1].reject(13)
  else jobs[site - 1].resolve([4, 5, 2][site - 1])
}
try { console.log(JSON.stringify({ checkpoints, trace, latest: (await load).latest, awaits: jobs.length })) }
catch (reason) { console.log(JSON.stringify({ checkpoints, trace, reason, awaits: jobs.length })) }
