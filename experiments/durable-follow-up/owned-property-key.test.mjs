import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { createOwnedPropertyKeys, propertyKeyIndex, ordinaryOwnPropertyKeys, ownArrayIndex } from './owned-property-key.mjs'

test('internal key domain admits only exact strings, integer aliases and run-owned local Symbol identity', () => {
  const scope = createOwnedPropertyKeys(), anotherRun = createOwnedPropertyKeys()
  const a = scope.symbol('same'), b = scope.symbol('same')
  assert.notEqual(a, b)
  assert.notEqual(a, anotherRun.symbol('same'))
  assert.equal(scope.resolve(a), a)
  assert.equal(scope.resolve(1), scope.resolve('1'))
  assert.notEqual(scope.resolve(1), scope.resolve('01'))
  assert.equal(propertyKeyIndex(-0), '0')
  const fake = { toString() { assert.fail('arbitrary conversion must not run') } }
  assert.throws(() => scope.resolve(fake), /Invalid internal property key/)
  assert.throws(() => scope.resolve(scope.journal(a)), /Invalid internal property key/)
  assert.throws(() => anotherRun.resolve(a), /Invalid internal property key/)
  assert.throws(() => scope.resolve(Symbol('same')), /Invalid internal property key/)
})

test('OrdinaryOwnPropertyKeys safe classifier matches a held-out native key ordering', () => {
  const scope = createOwnedPropertyKeys(), a = scope.symbol('same'), b = scope.symbol('same')
  const nativeA = Symbol('same'), nativeB = Symbol('same')
  const keys = [a, '', '4294967295', '100', '-0', '4294967294', b, '01', '0', '4294967296', '9']
  const native = Object.create(null)
  for (const key of keys) native[key === a ? nativeA : key === b ? nativeB : key] = 1
  const internal = ordinaryOwnPropertyKeys(keys, scope.isSymbol)
  const expected = Reflect.ownKeys(native).map(key => key === nativeA ? a : key === nativeB ? b : key)
  assert.deepEqual(internal, expected)
  assert.equal(ownArrayIndex('4294967294'), 4294967294)
  assert.equal(ownArrayIndex('4294967295'), null)
  for (const name of ['+0', '-0', '00', '01', '1e0', '4294967296']) assert.equal(ownArrayIndex(name), null)
})
