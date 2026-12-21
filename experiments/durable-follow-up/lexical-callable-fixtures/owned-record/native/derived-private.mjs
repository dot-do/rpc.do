import { deepStrictEqual } from 'node:assert'

const mode = process.argv[2], trace = []
globalThis.observe = value => trace.push(value)
try {
  let result
  if (mode === 'success') result = await import('../derived-private/success.mjs')
  else if (mode === 'wrong-brand') result = await import('../derived-private/wrong-brand.mjs')
  else if (mode === 'base-throw') result = await import('../derived-private/base-throw.mjs')
  else if (mode === 'typed') result = await import('../derived-private-typed/emitted/entry.mjs')
  else throw Error('Unknown native fixture')
  console.log(JSON.stringify({ trace, latest: result.latest }))
} catch (error) {
  if (mode === 'base-throw') {
    // The capture stays inside this controlled native proof: it can inspect
    // brands of a failed object that the actual fixture cannot publish.
    let capture, child, failure
    class Base {
      #slot
      constructor(n) { this.#slot = n; capture = this; throw 42 }
      static branded(x) { return #slot in x }
    }
    class Derived extends Base {
      #slot
      constructor(n) { super(n + 2); this.#slot = n + 10 }
      static branded(x) { return #slot in x }
    }
    try { child = new Derived(9) } catch (value) { failure = value }
    deepStrictEqual([failure, child, Base.branded(capture), Derived.branded(capture)], [42, undefined, true, false])
  }
  console.log(JSON.stringify({ trace, error: typeof error === 'number' ? error : error.name }))
}
