const trace = []
globalThis.observe = value => trace.push(value)
const cases = {
 normal: () => import('../iterator-close/normal.mjs'),
 pending: () => import('../iterator-close/pending-throw.mjs'),
 break: () => import('../iterator-close/break-throw.mjs'),
 set: () => import('../iterator-close/set-throw.mjs'),
 next: () => import('../iterator-close/next-throw.mjs'),
}
try {
  const {latest} = await cases[process.argv[2]]()
  console.log(JSON.stringify({trace,latest}))
} catch (reason) {
  if (typeof reason !== 'number' && !(reason instanceof TypeError)) throw reason
  console.log(JSON.stringify({trace,reason:reason instanceof TypeError ? 'TypeError' : reason}))
}
