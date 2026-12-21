const fixture = process.argv[2]
const choices = {
  'chain-three': () => import('./chain-three/c.js'),
  'chain-reject': () => import('./chain-reject/c.js'),
  'chain-recover': () => import('./chain-recover/c.js'),
  'branch-fulfill': () => import('./branch-fulfill/c.js'),
  'branch-recover': () => import('./branch-recover/c.js'),
  'branch-pass': () => import('./branch-pass/c.js'),
  'branch-rethrow': () => import('./branch-rethrow/c.js'),
  'branch-throw': () => import('./branch-throw/c.js'),

  'then-ok': () => import('./then-ok/c.js'),
  'then-reject': () => import('./then-reject/c.js'),
  'promise-ok': () => import('./promise-ok/c.js'),
  'promise-reject': () => import('./promise-reject/c.js'),
}
if (!Object.hasOwn(choices, fixture)) throw Error('Unknown control')
const observed = []
globalThis.observe = (value) => observed.push(value)
let status = 'ok', rejection
try { await choices[fixture]() }
catch (error) {
  if (error !== (fixture === 'branch-throw' ? 777 : 42)) throw error
  rejection = error
  status = 'PromiseRejection'
}
const reactionScalar = fixture === 'chain-three' ? await Promise.resolve(42).then(x => { throw 7; }).then(x => { throw 999; }).then(x => { throw 888; }, e => e + 5) :
  fixture === 'chain-recover' ? await Promise.resolve(42).then(x => { throw 7; }, e => { throw 888; }).then(x => { throw 999; }, e => e + 5) :
  fixture === 'then-ok' ? await Promise.resolve(42).then(x => x + 5) :
  fixture === 'branch-fulfill' ? await Promise.resolve(42).then(x => x + 1, e => { throw 777; }) :
  fixture === 'branch-recover' ? await Promise.reject(42).then(x => { throw 777; }, e => e + 5) : undefined
process.stdout.write(JSON.stringify({ status, observed, rejection, reactionScalar }))
