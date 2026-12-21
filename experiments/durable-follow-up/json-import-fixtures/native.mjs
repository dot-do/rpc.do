const cases = {
  valid: () => import('./entry.mjs'),
  missing: () => import('./missing.mjs'),
  invalid: () => import('./invalid.mjs'),
}
const trace = []
globalThis.observe = (n) => trace.push(n)
const selected = process.argv[2]
if (!Object.hasOwn(cases, selected)) throw Error('Unknown comparison')
let status = 'ok'
try { await cases[selected]() }
catch (error) {
  if (!(error instanceof TypeError)) throw error
  status = error.code
}
process.stdout.write(JSON.stringify({ status, trace }))
