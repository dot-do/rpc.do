const trace = [], jobs = []
globalThis.observe = (value) => trace.push(value)
globalThis.pause = () => new Promise((resolve, reject) => jobs.push({ resolve, reject }))
const load = import(process.argv[3] === 'right' ? './alternate.mjs' : './entry.mjs')
load.catch(() => {})
for (let i = 0; jobs.length === 0 && i < 64; ++i) await new Promise(setImmediate)
if (jobs.length !== 1) throw Error('Expected one pending owned module')
const pending = [...trace]
jobs[0][process.argv[2] === 'reject' ? 'reject' : 'resolve']('fixture')
try {
  console.log(JSON.stringify({ pending, trace, latest: (await load).latest }))
} catch (reason) {
  console.log(JSON.stringify({ pending, trace, reason }))
}
