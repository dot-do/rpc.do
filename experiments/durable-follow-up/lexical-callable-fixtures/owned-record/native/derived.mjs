import { deepStrictEqual } from 'node:assert'

const mode = process.argv[2], trace = []
globalThis.observe = value => trace.push(value)
try {
  let result
  if (mode === 'success') result = await import('../derived/success.mjs')
  else if (mode === 'before') result = await import('../derived/before.mjs')
  else if (mode === 'base-throw') result = await import('../derived/base-throw.mjs')
  else if (mode === 'typed') result = await import('../derived-typed/emitted/entry.mjs')
  else throw Error('Unknown native fixture')
  console.log(JSON.stringify({ trace, latest: result.latest }))
} catch (error) {
  // Separate native control confirms base hit count/newTarget identity
  // even though a failed module cannot export its unfinished receiver.
  const writes = []
  class Base {
    constructor(value) { this.raw = value; writes.push([value, new.target.name]); if (mode === 'base-throw') throw 42 }
  }
  let child, failure
  try {
    if (mode === 'before') {
      class Derived extends Base { constructor(n) { this.extra = n; super(n + 2) } }
      child = new Derived(9)
    } else {
      class Derived extends Base { constructor(n) { super(n + 2); this.extra = n } }
      child = new Derived(9)
    }
  } catch (e) { failure = typeof e === 'number' ? e : e.name }
  deepStrictEqual([writes, child, failure], mode === 'before' ? [[], undefined, 'ReferenceError'] :
    [[[11, 'Derived']], undefined, 42])
  console.log(JSON.stringify({ trace, error: typeof error === 'number' ? error : error.name }))
}
