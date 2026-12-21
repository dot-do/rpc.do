const trace = [], jobs = []
globalThis.observe = (value) => trace.push(value)
globalThis.pause = () => new Promise((resolve, reject) => jobs.push({ resolve, reject }))
const load = import('./entry.mjs')
load.catch(() => {})
for (let i = 0; jobs.length < 2 && i < 64; ++i) await new Promise(setImmediate)
if (jobs.length !== 2) throw Error('Expected two pending bodies')
const checkpoints = [], sameTurn = process.argv[3] === 'same-turn'
let firstMicrotask
for (const owner of process.argv[2] === 'forward' ? [0, 1] : [1, 0]) {
  checkpoints.push([...trace])
  jobs[owner][process.argv[2] === 'reject-right' && owner === 1 ? 'reject' : 'resolve'](process.argv[2] === 'reject-right' && owner === 1 ? 'fixture' : [4, 9][owner])
  if (!sameTurn) await new Promise(setImmediate)
}
if (sameTurn) await new Promise(resolve => queueMicrotask(() => { firstMicrotask = [...trace]; resolve() }))
try {
  console.log(JSON.stringify({ checkpoints, trace, ...(sameTurn ? { firstMicrotask } : {}), latest: (await load).latest }))
} catch (reason) {
  console.log(JSON.stringify({ checkpoints, trace, ...(sameTurn ? { firstMicrotask } : {}), reason }))
}
