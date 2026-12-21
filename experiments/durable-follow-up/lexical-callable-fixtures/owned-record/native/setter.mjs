import { deepStrictEqual } from 'node:assert'

const mode = process.argv[2], trace = []
globalThis.observe = value => trace.push(value === undefined ? { kind: 'undefined' } : value)
try {
  let result
  if (mode === 'success') result = await import('../setter/success.mjs')
  else if (mode === 'abrupt') result = await import('../setter/abrupt.mjs')
  else if (mode === 'no-setter') result = await import('../accessor/no-setter.mjs')
  else throw Error('Unknown native fixture')
  console.log(JSON.stringify({ trace, latest: result.latest }))
} catch (error) {
  if (mode === 'abrupt') {
    const base = { set value(v) { this.raw = v; throw 42; } }
    const child = { __proto__: base }
    const peer = { __proto__: base }
    let thrown
    try { child.value = 9 } catch (value) { thrown = value }
    deepStrictEqual([child.raw, peer.raw, base.raw, thrown], [9, undefined, undefined, 42])
  }
  console.log(JSON.stringify({ trace, error: typeof error === 'number' ? error : error.name }))
}
