import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { reduceOwnedArrayLength } from './owned-array-length.mjs'

test('shared descending array length transition matches native with and without a protected slot', () => {
  for (const protectedIndex of [-1, 0, 1, 3])
    for (const requested of [0, 1, 2, 4, 5])
      for (const writable of [undefined, false]) {
        const array = [10, 11, 12, 13]
        if (protectedIndex >= 0) Object.defineProperty(array, String(protectedIndex), { configurable: false })
        const update = { value: requested, ...(writable === undefined ? {} : { writable }) }
        const state = Object.getOwnPropertyDescriptor(array, 'length')
        const slots = [0, 1, 2, 3].map(i => Object.getOwnPropertyDescriptor(array, String(i)))
        const result = reduceOwnedArrayLength(state, update, i => slots[i])
        assert.equal(result.ok, Reflect.defineProperty(array, 'length', update))
        assert.deepEqual(result.descriptor, Object.getOwnPropertyDescriptor(array, 'length'))
        assert.deepEqual(result.deleted, [3, 2, 1, 0].filter(i => !Object.hasOwn(array, i)))
      }
})
