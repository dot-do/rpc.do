import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { ownedExpressionValue, ownedMemberError, reduceOwnedMemberCall } from './owned-member-call.mjs'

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
