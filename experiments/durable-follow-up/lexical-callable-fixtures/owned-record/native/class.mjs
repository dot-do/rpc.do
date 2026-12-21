import { deepStrictEqual } from 'node:assert'

const mode = process.argv[2], trace = []
globalThis.observe = value => trace.push(value)
try {
  let result
  if (mode === 'success') result = await import('../class/success.mjs')
  else if (mode === 'abrupt') result = await import('../class/abrupt.mjs')
  else if (mode === 'typed') result = await import('../class-typed/emitted/entry.mjs')
  else throw Error('Unknown native fixture')
  console.log(JSON.stringify({ trace, latest: result.latest }))
} catch (error) {
  // Catch outside the failed module; verify the constructor write happened
  // even though assignment of the newly constructed value never did.
  const effects = []
  class Control {
    constructor(value) { this.raw = value; effects.push(this.raw); throw 42 }
  }
  let failedTarget, reason
  try { failedTarget = new Control(9) } catch (value) { reason = value }
  deepStrictEqual([effects, failedTarget, reason], [[9], undefined, 42])
  console.log(JSON.stringify({ trace, error }))
}
