import { deepStrictEqual } from 'node:assert'

const mode = process.argv[2], trace = []
globalThis.observe = value => trace.push(value === undefined ? { kind: 'undefined' } : value)
try {
  let result
  if (mode === 'reflect') result = await import('../array-exotic/reflect.mjs')
  else if (mode === 'strict') result = await import('../array-exotic/strict.mjs')
  else if (mode === 'growth') result = await import('../array-exotic/growth.mjs')
  else throw Error('Unknown native fixture')
  console.log(JSON.stringify({ trace, latest: result.latest }))
} catch (error) {
  const a = [10, 11, 12, 13]
  Object.defineProperty(a, '1', { configurable: false })
  let reason
  try { Object.defineProperty(a, 'length', { value: 0, writable: false }) } catch (e) { reason = e.name }
  const descriptor = Object.getOwnPropertyDescriptor(a, 'length')
  deepStrictEqual([reason, a.length, 1 in a, 2 in a, 3 in a, descriptor.writable],
    ['TypeError', 2, true, false, false, false])
  console.log(JSON.stringify({ trace, error: error.name }))
}
