const trace = [], jobs = [], checkpoints = []
globalThis.observe = n => trace.push(n)
globalThis.pause = () => new Promise((resolve, reject) => jobs.push({ resolve, reject }))
const mode = process.argv[2], left = Number(process.argv[3])
const load = import('./entry.mjs')
load.catch(() => {})
for (let i = 0; jobs.length < 2 && i < 64; i++) await new Promise(setImmediate)
if (jobs.length !== 2) throw Error('Expected two pending fixture owners')
checkpoints.push([...trace])
jobs[0][mode === 'reject' ? 'reject' : 'resolve'](mode === 'reject' ? 'fixture' : left)
await new Promise(setImmediate)
checkpoints.push([...trace])
jobs[1].resolve(9)
await new Promise(setImmediate)
try { console.log(JSON.stringify({ checkpoints, trace, awaits: jobs.length, latest: (await load).latest })) }
catch (reason) { console.log(JSON.stringify({ checkpoints, trace, awaits: jobs.length, reason })) }
