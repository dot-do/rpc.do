const mode = process.argv[2]
const controls = {
  slowfirst: ['./slowfirst.mjs', ['./slow.mjs', './fast.mjs']],
  fastfirst: ['./fastfirst.mjs', ['./fast.mjs', './slow.mjs']],
  fasttie: ['./fasttie.mjs', ['./fast.mjs', './peer.mjs']],
  peertie: ['./peertie.mjs', ['./peer.mjs', './fast.mjs']],
}
const trace = []
globalThis.observe = value => trace.push(value)
const [entry, leaves] = controls[mode]
const getFailure = path => import(path).then(() => { throw Error('Expected failure') }, reason => reason)
const failure = await getFailure(entry)
const siblingFailures = await Promise.all(leaves.map(getFailure))
const repeat = await getFailure(entry)
console.log(JSON.stringify({ failure, siblingFailures, repeat, trace }))
