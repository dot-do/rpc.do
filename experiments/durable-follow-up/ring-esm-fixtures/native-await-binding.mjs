const cases = {
  'bind-null-ok': () => import('./bind-null-ok/c.js'),
  'bind-null-reject': () => import('./bind-null-reject/c.js'),
  'bind-boolean-value': () => import('./bind-boolean-value/c.js'),
  'bind-boolean-reason': () => import('./bind-boolean-reason/c.js'),
  'bind-status-value': () => import('./bind-status-value/c.js'),
  'bind-status-reason': () => import('./bind-status-reason/c.js'),
  'bind-settled-value': () => import('./bind-settled-value/c.js'),
  'bind-settled-reason': () => import('./bind-settled-reason/c.js'),
  'bind-all-reject': () => import('./bind-all-reject/c.js'),
  'bind-all-second': () => import('./bind-all-second/c.js'),
  'bind-all-first': () => import('./bind-all-first/c.js'),
  'bind-chain-throw': () => import('./bind-chain-throw/c.js'),
  'bind-chain-recover': () => import('./bind-chain-recover/c.js'),
  'bind-chain-init': () => import('./bind-chain-init/c.js'),
  'bind-init-ok': () => import('./bind-init-ok/c.js'),
  'bind-init-reject': () => import('./bind-init-reject/c.js'),
  'bind-write-ok': () => import('./bind-write-ok/c.js'),
  'bind-write-reject': () => import('./bind-write-reject/c.js'),
}
const fixture = process.argv[2], observed = []
if (!Object.hasOwn(cases, fixture)) throw Error('Unknown test control')
globalThis.observe = (n) => observed.push(n)
let status = 'ok', rejection, latest
try { ({ latest } = await cases[fixture]()) }
catch (error) {
  if (fixture === 'bind-null-reject' ? error !== null : fixture === 'bind-chain-throw' ? error !== 9 : error !== 42 || !fixture.endsWith('-reject')) throw error
  status = 'PromiseRejection'
  rejection = error
}
process.stdout.write(JSON.stringify({ status, observed, rejection, latest }))
