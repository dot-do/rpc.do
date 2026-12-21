const cases = {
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
  if (error !== 42 || !fixture.endsWith('-reject')) throw error
  status = 'PromiseRejection'
  rejection = error
}
process.stdout.write(JSON.stringify({ status, observed, rejection, latest }))
