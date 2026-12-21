import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { ownedExpressionValue, ownedMemberError, reduceOwnedMemberCall, reduceOwnedMemberUpdate } from './owned-member-call.mjs'

test('the shared MemberCall reduction retains saved reference and skips later transition on abrupt argument', () => {
  const receiver = {}, old = {}, replacement = {}
  const events = []
  let slot = old
  const run = (failure, initial = old) => {
    slot = initial
    events.length = 0
    return reduceOwnedMemberCall({
      reference() { events.push('GetValue'); return ownedExpressionValue({ receiver, target: slot }) },
      argument(stage) {
        events.push(stage)
        if (stage === 'replace') { slot = replacement; return ownedExpressionValue(7) }
        return failure ? ownedMemberError('missing', 'argument-GetValue') : ownedExpressionValue(8)
      },
      isCallable(target) { events.push('IsCallable'); return target === old || target === replacement },
      invoke(target, args, actualReceiver) {
        events.push('frame')
        assert.equal(target, old)
        assert.equal(actualReceiver, receiver)
        assert.equal(slot, replacement)
        assert.deepEqual(args, [7, 8])
        return 15
      },
    }, ['replace', 'later'])
  }
  assert.deepEqual(run(false), { kind: 'return', value: 15 })
  assert.deepEqual(events, ['GetValue', 'replace', 'later', 'IsCallable', 'frame'])
  assert.deepEqual(run(true), ownedMemberError('missing', 'argument-GetValue'))
  assert.deepEqual(events, ['GetValue', 'replace', 'later'])
  assert.equal(slot, replacement)
  assert.deepEqual(run(false, 9), ownedMemberError('Owned member is not callable', 'IsCallable'))
  assert.deepEqual(events, ['GetValue', 'replace', 'later', 'IsCallable'])
})

test('compound update stage reducer returns sum, propagates all abrupt origins and never rereads Reference', () => {
  const reference = Object.freeze({ receiver: 'left', key: 'field' })
  const events = []
  function run(failure) {
    events.length = 0
    const stage = (name, value) => {
      events.push(name)
      return failure === name ? ownedMemberError('abrupt', name) : ownedExpressionValue(value)
    }
    return reduceOwnedMemberUpdate({
      reference: () => stage('reference', reference),
      get: saved => { assert.equal(saved, reference); return stage('get', 7) },
      rhs: () => stage('rhs', 1),
      apply: (left, right) => stage('add', left + right),
      set: (saved, value) => {
        assert.equal(saved, reference)
        assert.equal(value, 8)
        return stage('set', 99)
      },
    })
  }
  assert.deepEqual(run(null), { kind: 'return', value: 8 })
  const steps = ['reference', 'get', 'rhs', 'add', 'set']
  assert.deepEqual(events, steps)
  for (const [index, stage] of steps.entries()) {
    assert.deepEqual(run(stage), ownedMemberError('abrupt', stage))
    assert.deepEqual(events, steps.slice(0, index + 1))
  }
})
