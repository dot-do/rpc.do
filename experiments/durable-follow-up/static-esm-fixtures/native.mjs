// Native comparison for these six hand-authored, inert fixtures only.
const fixture = process.argv[2]
if (fixture !== 'benign' && fixture !== 'tdz') throw Error('Unknown native fixture')
const imports = {
  benign: () => import('./benign/c.js'),
  tdz: () => import('./tdz/c.js'),
}
const observed = []
globalThis.observe = (n) => observed.push(n)
let status = 'ok'
try {
  await imports[fixture]()
} catch (error) {
  if (!(error instanceof ReferenceError)) throw error
  status = error.name
}
process.stdout.write(JSON.stringify({ status, observed }))
