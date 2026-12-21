import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { validateAndApplyOwnedDataDescriptor } from './owned-data-descriptor.mjs'

test('ValidateAndApply owned data descriptor matches native SameValue and nonconfigurable rules', () => {
  for (const [current, update] of [
    [undefined, {}],
    [undefined, { value: 7, writable: true }],
    [{ value: -0, writable: false, configurable: false, enumerable: false }, { value: 0 }],
    [{ value: -0, writable: false, configurable: false, enumerable: false }, { value: -0 }],
    [{ value: NaN, writable: false, configurable: false, enumerable: true }, { value: NaN }],
    [{ value: 7, writable: false, configurable: false, enumerable: true }, { value: 8 }],
    [{ value: 7, writable: false, configurable: false, enumerable: true }, { writable: true }],
    [{ value: 7, writable: false, configurable: false, enumerable: true }, { enumerable: false }],
    [{ value: 7, writable: false, configurable: false, enumerable: true }, { configurable: true }],
    [{ value: 7, writable: true, configurable: false, enumerable: true }, { value: 8, writable: false }],
    [{ value: 7, writable: false, configurable: true, enumerable: true }, { value: 8, writable: true, enumerable: false }],
    [{ value: undefined, writable: false, configurable: false, enumerable: true }, { value: undefined }],
  ]) {
    const object = Object.create(null)
    if (current) Object.defineProperty(object, 'x', current)
    const expected = Reflect.defineProperty(object, 'x', update) ? Object.getOwnPropertyDescriptor(object, 'x') : null
    assert.deepEqual(validateAndApplyOwnedDataDescriptor(current, update), expected)
  }
})

test('nonextensible data descriptor transition refuses only creation, not allowed own updates', () => {
  for (const [current, update] of [
    [undefined, {}],
    [undefined, { value: 7 }],
    [{ value: 7, writable: true, configurable: true, enumerable: true }, { value: 8 }],
    [{ value: 7, writable: true, configurable: true, enumerable: true }, { writable: false, configurable: false }],
    [{ value: 7, writable: false, configurable: false, enumerable: true }, { value: 7 }],
    [{ value: 7, writable: false, configurable: false, enumerable: true }, { value: 8 }],
  ]) {
    const object = Object.create(null)
    if (current) Object.defineProperty(object, 'x', current)
    Object.preventExtensions(object)
    const expected = Reflect.defineProperty(object, 'x', update) ? Object.getOwnPropertyDescriptor(object, 'x') : null
    assert.deepEqual(validateAndApplyOwnedDataDescriptor(current, update, false), expected)
  }
})
