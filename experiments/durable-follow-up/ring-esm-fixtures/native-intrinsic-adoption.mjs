const modes = { adopt: () => import('./adopt-ok/c.js'), scalar: () => import('./adopt-control/c.js'), reject: () => import('./adopt-reject/c.js'), throw: () => import('./direct-throw/c.js') }
const mode = process.argv[2]
if (!Object.hasOwn(modes, mode)) throw Error('Unknown fixture')
const observed = []
let ticks = 0, bodyAt = null
function tick() { if (++ticks < 16 && bodyAt === null) queueMicrotask(tick) }
globalThis.observe = (value) => {
  observed.push(value)
  if (value === 1) queueMicrotask(tick)
  if (value === 8 && bodyAt === null) bodyAt = ticks
}
await modes[mode]()
const scalar = mode === 'reject' ? await Promise.resolve(7).then(x => Promise.reject(x + 5)).then(x => { throw 999; }, e => e + 30) :
  mode === 'throw' ? await Promise.resolve(7).then(x => { throw 12; }).then(x => { throw 999; }, e => e + 30) : mode === 'adopt' ? await Promise.resolve(42).then(x => Promise.resolve(x + 5)).then(x => x + 1)
  : await Promise.resolve(42).then(x => x + 5).then(x => x + 1)
process.stdout.write(JSON.stringify({ observed, bodyAt, scalar }))
