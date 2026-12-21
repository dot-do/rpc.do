import { deepStrictEqual } from 'node:assert'

const trace = []
globalThis.observe = value => trace.push(value)
const mode = process.argv[2]
try {
  let actual
  if (mode === 'distinct') actual = await import('../reference-arguments/distinct.mjs')
  else if (mode === 'equal') actual = await import('../reference-arguments/equal.mjs')
  else if (mode === 'noncallable') actual = await import('../reference-arguments/noncallable.mjs')
  else throw Error('Unknown native fixture')
  console.log(JSON.stringify({ trace, latest: actual.latest }))
} catch (error) {
  // The negative fixture cannot provide its exported object after failed
  // evaluation. Check independently that argument assignment occurred.
  const owner = { run: 9 }
  function replacement(a, b) { return a + b }
  let referenceError
  try { owner.run((owner.run = replacement, 1), 2) } catch (e) { referenceError = e.name }
  deepStrictEqual({ referenceError, installed: owner.run === replacement }, { referenceError: 'TypeError', installed: true })
  console.log(JSON.stringify({ trace, error: error.name }))
}
