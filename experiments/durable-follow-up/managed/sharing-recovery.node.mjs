import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actions } from './actions.mjs'
import { artifact, due, fixture, input, start } from './fixture.mjs'
import { virtualClock } from './scheduler.mjs'

const computation = { policy: 'reconnect@1', variant: 'control' }
const request = { artifact, input, computation }

// Use the persisted owner. Defer the provider response so a second executor
// can deliver a receipt wake while the original paid request is still open.
async function pendingClaim(t, beforeMiss) {
  const f = await fixture(t, {
    defaults: { computation: computation.policy, freshness: 'edition-1' },
    grant: { allowReuse: true },
  })
  const clock = virtualClock(start)
  const started = Promise.withResolvers()
  const response = Promise.withResolvers()
  const dispatches = []
  const lookups = []
  const executor = (store = f.observe()) =>
    actions({
      store,
      clock,
      afterWait() {},
      async judge(call) {
        dispatches.push(call)
        started.resolve()
        await response.promise
        return {
          attempt: call.attempt,
          model: call.model,
          evidence: call.note,
          cost: 1,
          confidence: 0.93,
          decision: 'dated',
          day: '2028-01-17',
        }
      },
      async receipt(call) {
        lookups.push(call)
        await beforeMiss?.(lookups.length)
        return null
      },
    })
  const payer = executor().run(request, 'R1')
  await Promise.race([started.promise, payer.then(() => assert.fail('Expected a provider call'))])
  async function confirm() {
    response.resolve()
    assert.equal((await payer).state, 'waiting')
    const a = await f.action('R1')
    assert.equal(a.due, due)
    assert.equal(a.remaining.units, 0)
    assert.equal((await f.get('Computation', a.computation.id)).state, 'confirmed')
    return a
  }
  return { f, clock, executor, confirm, dispatches, lookups }
}

test('a late paid response settles the original claim after an earlier receipt miss', async (t) => {
  const { f, clock, executor, confirm, dispatches, lookups } = await pendingClaim(t)
  const peer = executor()
  const first = (await f.action('R1')).wait
  await clock.advanceTo(first.at)
  assert.equal(await peer.deliver(first), true)
  assert.equal(lookups.length, 1)
  const retry = (await f.action('R1')).wait
  assert.ok(retry.at > first.at)
  const payer = await confirm()
  assert.deepEqual((await f.get('Pending', 'index')).items, [payer.wait])
  await clock.advanceTo(retry.at)
  assert.equal(await peer.deliver(retry), false)
  assert.deepEqual(await f.action('R1'), payer)
  assert.equal(dispatches.length, 1)
  assert.deepEqual(lookups, dispatches)
})

test('a joined Action reloads the late confirmation on its delayed check after restart', async (t) => {
  const { f, clock, executor, confirm, dispatches, lookups } = await pendingClaim(t)
  const peer = executor()
  assert.equal((await peer.run(request, 'R2')).state, 'reserved')
  const first = (await f.action('R2')).wait
  await clock.advanceTo(first.at)
  assert.equal(await peer.deliver(first), true)
  assert.equal(lookups.length, 1)
  const payer = await confirm()
  await f.restart()
  const retry = (await f.get('Pending', 'index')).items.find((item) => item.key === 'R2')
  assert.ok(retry.at > first.at)
  await clock.advanceTo(retry.at)
  const recovered = executor()
  assert.equal(await recovered.deliver(retry), true)
  const follower = await f.action('R2')
  assert.equal(follower.state, 'waiting')
  assert.equal(follower.computation.units, 0)
  assert.notEqual(follower.attempt, payer.attempt)
  assert.deepEqual(follower.judgment, payer.judgment)
  assert.notEqual(follower.wait.wake, payer.wait.wake)
  assert.equal(dispatches.length, 1)
  assert.deepEqual(lookups, dispatches)
})

test('a stale receipt miss cannot consume a newer wake for the same attempt', async (t) => {
  const entered = Promise.withResolvers()
  const release = Promise.withResolvers()
  const { f, clock, executor, confirm, dispatches } = await pendingClaim(t, async (lookup) => {
    if (lookup === 1) {
      entered.resolve()
      await release.promise
    }
  })
  const peer = executor()
  await peer.run(request, 'R2')
  const first = (await f.action('R2')).wait
  await clock.advanceTo(first.at)
  const slow = peer.deliver(first)
  await Promise.race([entered.promise, slow.then(() => assert.fail('Expected a receipt lookup'))])
  await executor().deliver(first)
  const retry = (await f.action('R2')).wait
  assert.ok(retry.at > first.at)
  release.resolve()
  await slow
  assert.deepEqual((await f.action('R2')).wait, retry)
  const payer = await confirm()
  await clock.advanceTo(retry.at)
  assert.equal(await peer.deliver(retry), true)
  assert.deepEqual((await f.action('R2')).judgment, payer.judgment)
  assert.equal(dispatches.length, 1)
})

test('a missing computation holds only the affected Action and consumes its receipt wake', async (t) => {
  const { f, clock, executor, confirm, dispatches, lookups } = await pendingClaim(t)
  assert.equal((await executor().run(request, 'R2')).state, 'reserved')
  const follower = await f.action('R2')
  const owner = f.observe()
  // Simulate a missing point read for this recovery without deleting the
  // payer's reservation or interfering with its subsequent confirmation.
  const peer = executor({
    transaction: (fn) =>
      owner.transaction((tx) =>
        fn({
          ...tx,
          get: async (type, id) =>
            type === 'Computation' && id === follower.computation.id ? null : tx.get(type, id),
        })
      ),
  })
  await clock.advanceTo(follower.wait.at)
  assert.equal(await peer.deliver(follower.wait), true)
  assert.equal(await peer.deliver(follower.wait), false)
  const held = await f.action('R2')
  assert.equal(held.state, 'held')
  assert.equal(held.wait, undefined)
  assert.equal(held.judgment, undefined)
  const payer = await confirm()
  assert.deepEqual((await f.get('Pending', 'index')).items, [payer.wait])
  assert.equal(dispatches.length, 1)
  assert.deepEqual(lookups, [])
})
