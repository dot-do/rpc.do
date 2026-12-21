const cases = {
  valid: () => import('./valid/entry.mjs'),
  unicode: () => import('./unicode/entry.mjs'),
  surrogate: () => import('./surrogate/entry.mjs'),
  duplicate: () => import('./duplicate/entry.mjs'),
}
const wanted = process.argv[2], trace = []
globalThis.observe = (n) => trace.push(n)
if (!Object.hasOwn(cases, wanted)) throw Error('Unknown fixture')
let status = 'ok'
try { await cases[wanted]() }
catch (e) {
  if (!(e instanceof SyntaxError)) throw e
  status = 'SyntaxError'
}
process.stdout.write(JSON.stringify({ status, trace }))
