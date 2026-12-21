const cases = {
  hoisted: () => import('./hoisted/entry.mjs'),
  named: () => import('./named/entry.mjs'),
  rebound: () => import('./rebound/entry.mjs'),
  lexical: () => import('./lexical/entry.mjs'),
  duplicate: () => import('./duplicate/entry.mjs'),
  late: () => import('./late/entry.mjs'),
}
const fixture = process.argv[2], observed = []
globalThis.observe = (n) => observed.push(n)
if (!Object.hasOwn(cases, fixture)) throw Error('Unknown native fixture')
let status = 'ok'
try { await cases[fixture]() }
catch (error) {
  if (!(error instanceof ReferenceError || error instanceof SyntaxError)) throw error
  status = error.name
}
process.stdout.write(JSON.stringify({ status, observed }))
