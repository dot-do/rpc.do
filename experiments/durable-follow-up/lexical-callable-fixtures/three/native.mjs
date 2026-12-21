const trace = [], jobs = []
globalThis.observe = (value) => trace.push(value)
globalThis.pause = () => new Promise((resolve, reject) => jobs.push({ resolve, reject }))
const load = import('./entry.mjs')
let done = false
load.then(() => { done = true }, () => { done = true })
const checkpoints = []
for (const stage of [1, 2, 3]) {
  for (let i = 0; jobs.length < stage && !done && i < 64; ++i) await new Promise(setImmediate)
  if (jobs.length !== stage || done) throw Error('Expected next distinct suspended stage')
  checkpoints.push([...trace])
  const rejected = Number(process.argv[2]) === stage
  jobs[stage - 1][rejected ? 'reject' : 'resolve'](rejected ? 'fixture' : [4, 2, 5][stage - 1])
  if (rejected) break
}
try { console.log(JSON.stringify({ checkpoints, trace, latest: (await load).latest })) }
catch (reason) { console.log(JSON.stringify({ checkpoints, trace, reason })) }
