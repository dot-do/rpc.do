const trace = [], pending = []
globalThis.observe = (n) => trace.push(n)
globalThis.pause = () => new Promise((resolve) => pending.push(resolve))
const evaluation = import('./async-open-dag/c.js')
for (let i = 0; pending.length < 3 && i < 64; i++) await new Promise(setImmediate)
if (pending.length !== 3) throw Error('Expected three separately pending module bodies')
const prefixes = []
for (const n of [2, 0, 1]) {
  prefixes.push([...trace])
  pending[n]()
  await new Promise(setImmediate)
}
process.stdout.write(JSON.stringify({ prefixes, trace, latest: (await evaluation).latest }))
