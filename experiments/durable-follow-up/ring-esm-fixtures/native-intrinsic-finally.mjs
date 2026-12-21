const choices = {
  'finally-ok': () => import('./finally-ok/c.js'),
  'finally-reject': () => import('./finally-reject/c.js'),
  'finally-throw': () => import('./finally-throw/c.js'),
  'finally-control': () => import('./finally-control/c.js'),
}
const fixture = process.argv[2]
if (!Object.hasOwn(choices, fixture)) throw Error('Unknown control')
const observed = []
let ticks = 0, bodyAt = null, status = 'ok', rejection
function tick() { if (++ticks < 24 && bodyAt === null) queueMicrotask(tick) }
globalThis.observe = (value) => {
  observed.push(value)
  if (value === 1) queueMicrotask(tick)
  if (value === 8 && bodyAt === null) bodyAt = ticks
}
try { await choices[fixture]() }
catch (error) {
  if (error !== (fixture === 'finally-throw' ? 7 : 42)) throw error
  rejection = error
  status = 'PromiseRejection'
}
const scalar = fixture === 'finally-ok' ? await Promise.resolve(42).finally(() => 7) : undefined
process.stdout.write(JSON.stringify({ status, observed, rejection, bodyAt, scalar }))
