import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { createOwnedPropertyKeys, propertyKeyIndex } from './owned-property-key.mjs'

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
