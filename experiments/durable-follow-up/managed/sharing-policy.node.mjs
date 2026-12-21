import assert from 'node:assert/strict'
import { test } from 'node:test'
import { artifact, due, fixture, input } from './fixture.mjs'
import { program } from './program.mjs'

const computation = { policy: 'reconnect@1', variant: 'control' }
const request = { artifact, input, computation }
const defaults = { computation: 'reconnect@1', freshness: 'edition-1' }

async function setup(t, policy = defaults) {
  const f = await fixture(t, {
    delivery: 'pipeline',
    defaults: policy,
    grant: { allowReuse: true },
  })
  const w = await f.boot()
  return { f, w }
}

test('only an exact match under the same computation policy shares a bill', async (t) => {
  const { f, w } = await setup(t)
  const original = await w.rpc.run(request, 'R1')
  assert.equal(original.state, 'waiting')
  const second = await w.rpc.run(request, 'R2')
  assert.equal(second.state, 'waiting')
  assert.notEqual(second.id, original.id)
  assert.equal(f.charges().length, 1)

  // Each case changes one dependency relative to R1, including a single
  // trailing space in the evidence the judgment must quote exactly.
  for (const [key, change, expected] of [
    ['R3', { input: { ...input, id: 'O8' } }, 'waiting'],
    ['R4', { input: { ...input, revision: 2 } }, 'waiting'],
    ['R5', { input: { ...input, note: input.note + ' ' } }, 'review'],
    ['R6', { artifact: program('follow-up@2') }, 'waiting'],
    ['R7', { computation: { ...computation, variant: 'trial' } }, 'waiting'],
  ]) {
    const before = f.charges().length
    const plan = { ...request, ...change }
    assert.equal((await w.rpc.run(plan, key)).state, expected, key)
    assert.equal(f.charges().length, before + 1, key)
    assert.equal(f.charges().at(-1).note, plan.input.note)
  }
  await f.change('Defaults', 'sales', { model: 'model@2' })
  assert.equal((await w.rpc.run(request, 'R8')).state, 'waiting')
  assert.equal(f.charges().length, 7)
  assert.equal(f.charges().at(-1).model, 'model@2')
  await f.change('Defaults', 'sales', { model: 'model@1', freshness: 'edition-2' })
  assert.equal((await w.rpc.run(request, 'R9')).state, 'waiting')
  assert.equal(f.charges().length, 8)
  assert.equal(new Set(f.charges().map((bill) => bill.attempt)).size, 8)
})

test('retry pins sharing intent and the original defaults while a fresh invocation pays separately', async (t) => {
  const { f, w } = await setup(t)
  const first = await w.rpc.run(request, 'R1')
  const deliberate = await w.submit('R2', input)
  assert.equal(first.state, 'waiting')
  assert.equal(deliberate.state, 'waiting')
  assert.notEqual(deliberate.id, first.id)
  const bills = f.charges()
  assert.equal(bills.length, 2)
  assert.notEqual(bills[0].attempt, bills[1].attempt)
  const pinned = await f.action('R1')
  await f.change('Defaults', 'sales', {
    artifact: program('follow-up@2'),
    model: 'model@2',
    freshness: 'edition-2',
  })
  assert.deepEqual(await w.rpc.run(request, 'R1'), first)
  assert.equal((await w.rpc.run({ artifact, input }, 'R1')).state, 'conflict')
  assert.equal((await w.rpc.run(request, 'R2')).state, 'conflict')
  const variant = { ...request, computation: { ...computation, variant: 'trial' } }
  assert.equal((await w.rpc.run(variant, 'R1')).state, 'conflict')
  assert.deepEqual(await f.action('R1'), pinned)
  assert.deepEqual(f.charges(), bills)
})

test('revoking reuse before delivery blocks new work, retries, replay and both protected reads', async (t) => {
  const { f, w } = await setup(t)
  for (const key of ['R1', 'R2']) {
    assert.equal((await w.rpc.run(request, key)).state, 'waiting')
    assert.equal((await w.rpc.replay(key)).state, 'waiting')
  }
  assert.equal((await w.advance(due)).sends, 1)
  await f.change('Grant', 'sales', { revision: 2, allowReuse: false })
  const before = await f.history()
  assert.equal((await w.rpc.run(request, 'R3')).state, 'denied')
  for (const key of ['R1', 'R2']) {
    assert.equal((await w.rpc.run(request, key)).state, 'denied')
    assert.equal((await w.rpc.replay(key)).state, 'denied')
  }
  assert.deepEqual(await f.history(), before)
  const stats = await w.advance(due + 60_000)
  assert.deepEqual([stats.accepted, stats.reads], [2, 0])
  for (const key of ['R1', 'R2']) {
    const a = await f.action(key)
    assert.deepEqual([a.state, a.grantRevision, a.remaining.tasks], ['denied', 2, 1])
    assert.equal(a.observation, undefined)
  }
  assert.deepEqual((await f.get('Pending', 'index')).items, [])
  assert.equal(
    (await f.history()).some((entry) => entry.type === 'Task'),
    false
  )
  assert.equal(f.charges().length, 1)
})

test('the caller cannot enable a disabled policy or supply its own freshness', async (t) => {
  const { f, w } = await setup(t, {})
  const before = await f.history()
  assert.equal((await w.rpc.run(request, 'R1')).state, 'denied')
  assert.deepEqual(await f.history(), before)
  await f.change('Defaults', 'sales', defaults)
  const enabled = await f.history()
  for (const malformed of [
    null,
    { ...computation, variant: 1 },
    { ...computation, freshness: 'edition-1' },
  ]) {
    assert.equal((await w.rpc.run({ ...request, computation: malformed }, 'R1')).state, 'invalid')
  }
  assert.deepEqual(await f.history(), enabled)
  assert.deepEqual(f.charges(), [])
})

test('a pre-existing task rolls back the batch and only its Action is held', async (t) => {
  const { f, w } = await setup(t)
  await Promise.all(['R1', 'R2'].map((key) => w.rpc.run(request, key)))
  await w.advance(due)
  const id = 'reconnect/O7/R2'
  const prior = { id, action: 'unexplained' }
  await f.change('Task', id, prior)
  await w.advance(due + 60_000)
  assert.equal((await f.action('R1')).state, 'task')
  assert.equal((await f.action('R2')).state, 'held')
  assert.deepEqual(await f.get('Task', id), prior)
  assert.equal((await f.history()).filter((r) => r.type === 'Task').length, 2)
  assert.equal(f.charges().length, 1)
})

test('a target without the negotiated capability never falls back to a paid invocation', async (t) => {
  const f = await fixture(t, { defaults, grant: { allowReuse: true } })
  const w = await f.boot({ executor: 'workflow' })
  assert.equal((await w.rpc.capabilities()).computation, undefined)
  await assert.rejects(w.submit('R1', input, computation), /Unsupported computation/)
  assert.equal((await w.rpc.run(request, 'R1')).state, 'unsupported')
  assert.equal(await f.action('R1'), null)
  assert.equal(f.charges().length, 0)
})

test('loss of a computation link cannot convert a follower to legacy execution', async (t) => {
  const { f, w } = await setup(t)
  await Promise.all(['R1', 'R2'].map((key) => w.rpc.run(request, key)))
  await f.change('Action', 'R2', { computation: null })
  assert.equal((await w.rpc.replay('R2')).state, 'inconclusive')
  assert.equal((await w.rpc.run({ artifact, input }, 'R2')).state, 'held')
  await f.change('Grant', 'sales', { allowReuse: false })
  await w.advance(due)
  const done = await w.advance(due + 60_000)
  assert.equal(done.reads, 0)
  assert.equal((await f.action('R2')).state, 'held')
  assert.equal(
    (await f.history()).some((row) => row.type === 'Task'),
    false
  )
  assert.equal(f.charges().length, 1)
})

test('wide evidence regroups complete Actions before submitting the owner write', async (t) => {
  const { f, w } = await setup(t)
  const plan = { ...request, input: { ...input, note: '\u0001'.repeat(4096) } }
  const send = () => Promise.all(Array.from({ length: 16 }, (_, i) => w.rpc.run(plan, 'R' + i)))
  const refs = await send()
  assert.ok(refs.every((r) => r.state === 'review'))
  assert.equal(new Set(refs.map((r) => r.id)).size, 16)
  const history = await f.history()
  assert.deepEqual(await send(), refs)
  assert.deepEqual(await f.history(), history)
  assert.equal(f.charges().length, 1)
})
