const cases = {
  'cycle-precedence': () => import('./cycle-precedence/entry.js'),
  'cycle-missing': () => import('./cycle-missing/entry.js'),
  'cycle-tdz': () => import('./cycle-tdz/entry.js'),
  diamond: () => import('./diamond/entry.js'),
  ambiguous: () => import('./ambiguous/entry.js'),
  precedence: () => import('./precedence/entry.js'),
}
const chosen = process.argv[2]
if (!Object.hasOwn(cases, chosen)) throw Error('Unknown fixture')
const observed = []
globalThis.observe = (x) => observed.push(x)
let status = 'ok'
try { await cases[chosen]() }
catch (err) {
  if (!(err instanceof SyntaxError || err instanceof ReferenceError)) throw err
  status = err.name
}
process.stdout.write(JSON.stringify({ status, observed }))
