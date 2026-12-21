import { deepStrictEqual } from 'node:assert'

const mode = process.argv[2], trace = []
globalThis.observe = value => trace.push(value)
try {
  let result
  if (mode === 'success') result = await import('../compound/success.mjs')
  else if (mode === 'get-throw') result = await import('../compound/get-throw.mjs')
  else if (mode === 'rhs-throw') result = await import('../compound/rhs-throw.mjs')
  else if (mode === 'set-throw') result = await import('../compound/set-throw.mjs')
  else throw Error('Unknown native fixture')
  console.log(JSON.stringify({ trace, latest: result.latest }))
} catch (error) {
  const seen = []
  const base = {
    get value() { seen.push('get'); if (mode === 'get-throw') throw 41; return this.raw },
    set value(v) { seen.push('set'); this.raw = v; if (mode === 'set-throw') throw 43 },
  }
  const left = { __proto__: base, raw: 7 }
  const source = { get delta() { seen.push('rhs'); if (mode === 'rhs-throw') throw 42; return 1 } }
  let control
  try { left.value += source.delta } catch (value) { control = value }
  if (mode === 'get-throw') deepStrictEqual([seen, control, left.raw], [['get'], 41, 7])
  if (mode === 'rhs-throw') deepStrictEqual([seen, control, left.raw], [['get', 'rhs'], 42, 7])
  if (mode === 'set-throw') deepStrictEqual([seen, control, left.raw], [['get', 'rhs', 'set'], 43, 8])
  console.log(JSON.stringify({ trace, error }))
}
