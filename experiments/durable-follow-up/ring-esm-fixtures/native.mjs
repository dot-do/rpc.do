const fixtures = {
  'rosette-sequential': () => import('./rosette-sequential/c.js'),
  'rosette-sequential-reject': () => import('./rosette-sequential-reject/c.js'),
  'rosette-two-parallel': () => import('./rosette-two-parallel/c.js'),
  'rosette-two-reject': () => import('./rosette-two-reject/c.js'),
  'rosette-two-serial': () => import('./rosette-two-serial/c.js'),
  'rosette-ok': () => import('./rosette-ok/c.js'),
  'rosette-reject': () => import('./rosette-reject/c.js'),
  'eight-ok': () => import('./eight-ok/c.js'),
  'eight-reject': () => import('./eight-reject/c.js'),
  'eight-tdz': () => import('./eight-tdz/c.js'),
  'twochord-ok': () => import('./twochord-ok/c.js'),
  'twochord-reject': () => import('./twochord-reject/c.js'),
  'parallel-right-reject': () => import('./parallel-right-reject/c.js'),
  'parallel-ok': () => import('./parallel-ok/c.js'),
  'parallel-reject': () => import('./parallel-reject/c.js'),
  'two-both': () => import('./two-both/c.js'),
  'two-late': () => import('./two-late/c.js'),
  'two-early': () => import('./two-early/c.js'),
  'chord-tdz': () => import('./chord-tdz/c.js'),
  'chord-ok': () => import('./chord-ok/c.js'),
  'chord-reject': () => import('./chord-reject/c.js'),
  four: () => import('./four/c.js'),
  five: () => import('./five/c.js'),
  resolve: () => import('./resolve/c.js'),
  reject: () => import('./reject/c.js'),
  tdz: () => import('./tdz/c.js'),
}
const selected = process.argv[2]
if (!Object.hasOwn(fixtures, selected)) throw Error('Unknown fixture')
const observed = []
const rejection = new Error('fixture rejection')
globalThis.observe = (value) => observed.push(value)
globalThis.pause = (ok) => ok === 1 ? Promise.resolve() : Promise.reject(rejection)
let status = 'ok'
try {
  await fixtures[selected]()
} catch (err) {
  if (err !== rejection && !(err instanceof ReferenceError)) throw err
  status = err === rejection ? "FixtureRejection" : err.name
}
await new Promise((resolve) => setImmediate(resolve));

process.stdout.write(JSON.stringify({ status, observed }))
