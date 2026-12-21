import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reducePendingAggregate, reduceSettledAggregate, settledAggregateMode, settledAggregateOpcode } from './settled-aggregate.mjs'

test('pure settled aggregate prefix matches the independent native completion matrix', async () => {
  const variants = [[true, true], [true, false], [false, true], [false, false]]
  for (const mode of ['all', 'race', 'allSettled', 'any']) {
    assert.equal(settledAggregateMode(settledAggregateOpcode(mode)), mode)
    for (const [first, second] of variants) {
      const descriptor = { mode, inputs: [[first, 42], [second, 7]] }
      if (!first && !second && ['all', 'race'].includes(mode)) {
        assert.throws(() => reduceSettledAggregate(descriptor, 0), /Invalid settled aggregate/)
        continue
      }
      const promises = descriptor.inputs.map(([ok, n]) => ok ? Promise.resolve(n) : Promise.reject(n))
      let native
      try { native = { fulfilled: true, payload: await Promise[mode](promises) } }
      catch (error) {
        native = { fulfilled: false, payload: error instanceof AggregateError ?
          { name: error.name, errors: error.errors } : error }
      }
      const start = reduceSettledAggregate(descriptor, 0)
      const firstStep = reduceSettledAggregate(descriptor, 1)
      const secondStep = reduceSettledAggregate(descriptor, 2)
      assert.equal(start.completion, null)
      assert.deepEqual([start.state.remaining, firstStep.state.remaining, secondStep.state.remaining], [2, 1, 0])
      assert.equal([firstStep, secondStep].filter(({ completion }) => completion !== null).length, 1)
      assert.equal(Boolean(firstStep.completion), mode === 'race' || (mode === 'all' && !first) || (mode === 'any' && first))
      assert.deepEqual(firstStep.completion ?? secondStep.completion, native)
    }
  }
  assert.equal(settledAggregateMode('Promise.any'), null)
  const input = { mode: 'allSettled', inputs: [[false, 42], [false, 7]] }
  const record = reduceSettledAggregate(input, 2)
  record.completion.payload[0].reason = 999
  assert.equal(reduceSettledAggregate(input, 2).completion.payload[0].reason, 42)
  assert.throws(() => reduceSettledAggregate({ ...input, mode: 'all' }, 2), /Invalid settled aggregate/)
  assert.throws(() => reduceSettledAggregate({ ...input, state: record.state }, 2), /Invalid settled aggregate/)
  assert.throws(() => reduceSettledAggregate(input, 3), /Invalid settled aggregate/)
})

test('pending counted reducer bounds indexes independently of delivery sequence', () => {
  assert.deepEqual(reducePendingAggregate('all', [[0, true, 9]], 1).completion, { fulfilled: true, payload: [9] })
  const four = [[3, true, 4], [1, true, 2], [0, true, 1], [2, true, 3]]
  assert.equal(reducePendingAggregate('all', four.slice(0, 3), 4).completion, null)
  assert.deepEqual(reducePendingAggregate('all', four, 4).completion, { fulfilled: true, payload: [1, 2, 3, 4] })
  assert.throws(() => reducePendingAggregate('any', four, 5), /Invalid pending race reaction prefix/)
  assert.throws(() => reducePendingAggregate('any', [[4, true, 4]], 4), /Invalid pending race reaction prefix/)
  assert.throws(() => reducePendingAggregate('any', [[3, true, 4], [3, false, 2]], 4), /Invalid pending race reaction prefix/)
})
