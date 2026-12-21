const fixtures = {
  'evaluation-cache': () => import('./evaluation-cache/entry.mjs'),
  success: () => import('./success/entry.mjs'),
  missing: () => import('./missing/entry.mjs'),
  tdz: () => import('./tdz/entry.mjs'),
}
const selected = process.argv[2]
if (!Object.hasOwn(fixtures, selected)) throw Error('Unknown fixture')
const observed = []
globalThis.observe = (value) => observed.push(value)
let status = 'ok'
try { await fixtures[selected]() }
catch (error) {
  if (error?.code === 'ERR_MODULE_NOT_FOUND') status = 'ModuleNotFound'
  else if (error instanceof ReferenceError) status = 'ReferenceError'
  else throw error
}
process.stdout.write(JSON.stringify({ status, observed }))
