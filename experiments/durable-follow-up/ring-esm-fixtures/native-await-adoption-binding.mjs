const cases = {
  'bind-adopt-init': () => import('./bind-adopt-init/c.js'),
  'bind-adopt-recover': () => import('./bind-adopt-recover/c.js'),
  'bind-adopt-reject': () => import('./bind-adopt-reject/c.js'),
  'bind-adopt-control': () => import('./bind-adopt-control/c.js'),
}
const fixture = process.argv[2], observed = []
if (!Object.hasOwn(cases, fixture)) throw Error('Unknown test control')
let bodyAt = null, ticks = 0
function tick() { if (++ticks < 20 && bodyAt === null) queueMicrotask(tick) }
globalThis.observe = (n) => {
  observed.push(n)
  if (n === 1) queueMicrotask(tick)
  if ((n === 47 || n === 49) && bodyAt === null) bodyAt = ticks
}
let status = 'ok', latest, rejection
try { ({ latest } = await cases[fixture]()) }
catch (e) {
  if (e !== 44 || fixture !== 'bind-adopt-reject') throw e
  status = 'PromiseRejection'; rejection = e
}
process.stdout.write(JSON.stringify({ status, observed, latest, rejection, bodyAt }))
