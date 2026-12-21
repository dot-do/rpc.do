import assert from 'node:assert/strict'
import { test } from 'node:test'
import { artifact, due, fixture, input, start } from './fixture.mjs'
import { program } from './program.mjs'

const minute = 60_000
const computation = { policy: 'reconnect@1', variant: 'control' }
const request = { artifact, input, computation }
const setup = (t, grant) =>
  fixture(t, {
    delivery: 'pipeline',
    defaults: { computation: computation.policy, freshness: 'edition-1' },
    grant: { allowReuse: true, ...grant },
  })

test('SIGKILL after payment lets a different Action recover the bill before the payer resumes', async (t) => {
  const f = await setup(t)
  const first = await f.boot({ fault: 'after-charge', executor: 'workflow' })
  await assert.rejects(first.submit('R1', input, computation))
  assert.equal(await first.exit, 'SIGKILL')
  const original = await f.action('R1')
  const id = original.computation.id
  const pending = await f.get('Computation', id)
  assert.equal(pending.state, 'reserved')
  assert.equal(original.state, 'reserved')
  assert.equal(original.remaining.units, 0)
  assert.deepEqual(f.charges(), [{ attempt: original.attempt, model: 'model@1', note: input.note, cost: 1 }])
  assert.deepEqual(f.pending('R1'), request)

  await f.restart()
  const next = await f.boot({ now: start + minute, fault: 'duplicate-roll' })
  // This Action may read the result and create a task, but cannot pay for a call.
  await f.change('Grant', 'sales', { revision: 2, units: 0 })
  const joined = await next.submit('R2', input, computation)
  assert.equal(joined.state, 'waiting')
  assert.notEqual(joined.id, original.id)
  assert.deepEqual(await f.action('R1'), original)
  const confirmed = await f.get('Computation', id)
  const follower = await f.action('R2')
  assert.equal(confirmed.state, 'confirmed')
  assert.deepEqual(follower.judgment, confirmed.judgment)
  assert.equal(follower.judgment.attempt, original.attempt)
  assert.notEqual(follower.attempt, original.attempt)
  assert.equal(follower.computation.units, 0)
  assert.equal(follower.remaining.units, 0)
  assert.equal((await next.advance(start + minute)).lookups, 1)
  await f.change('Defaults', 'sales', {
    model: 'model@2',
    artifact: program('follow-up@2'),
    freshness: 'edition-2',
  })
  await next.stop()

  // Deliver the payer's receipt wake from disk. No new client call or lookup.
  await f.restart()
  const last = await f.boot({ now: start + 2 * minute, executor: 'workflow', fault: 'duplicate-roll' })
  const payer = await f.action('R1')
  assert.equal(payer.state, 'waiting')
  assert.deepEqual(payer.judgment, confirmed.judgment)
  assert.equal(payer.computation.units, 1)
  assert.equal(payer.remaining.units, 0)
  assert.notEqual(payer.wait.wake, follower.wait.wake)
  assert.equal((await last.advance(start + 2 * minute)).lookups, 0)
  await last.advance(due)
  const stats = await last.advance(due + minute)
  assert.equal(stats.lookups, 0)
  assert.equal(stats.rolls, 4) // receipt and deadline windows each delivered twice
  const history = await f.history()
  const tasks = history.filter((r) => r.type === 'Task')
  assert.deepEqual(tasks.map((r) => r.id).sort(), ['reconnect/O7/R1', 'reconnect/O7/R2'])
  const changes = history.filter((r) => r.type === 'Computation')
  assert.deepEqual(
    changes.map((r) => r.data.state),
    ['reserved', 'confirmed']
  )
  assert.equal(changes[0].act, history.find((r) => r.type === 'Action').act)
  for (const key of ['R1', 'R2']) {
    const a = await f.action(key)
    assert.equal(a.model, 'model@1')
    assert.equal(a.state, 'task')
    assert.equal(a.remaining.tasks, 0)
    assert.equal(a.wakes.length, 1)
    assert.deepEqual(await last.rpc.replay(key), { state: 'task', id: a.id, rev: 'follow-up@1' })
  }
  assert.deepEqual(await f.history(), history)
  assert.equal(f.charges().length, 1)
})

test('a hit spends no model units, a miss cannot overspend and one Action can run out of tasks', async (t) => {
  const f = await setup(t)
  const w = await f.boot()
  await w.submit('R1', input, computation)
  await f.change('Grant', 'sales', { revision: 2, units: 0, tasks: 0 })
  assert.equal((await w.submit('R2', input, computation)).state, 'waiting')
  assert.equal((await w.submit('R3', { ...input, revision: 2 }, computation)).state, 'exhausted')
  await f.change('Grant', 'sales', { revision: 3, units: 1, tasks: 1 })
  await w.advance(due)
  await w.advance(due + minute)
  assert.equal((await f.action('R2')).state, 'exhausted')
  const history = await f.history()
  assert.deepEqual(
    history.filter((r) => r.type === 'Task').map((r) => r.id),
    ['reconnect/O7/R1']
  )
  assert.equal(history.filter((r) => r.type === 'Computation').length, 2)
  assert.equal(f.charges().length, 1)
})

test('two authenticated workers racing on a miss have one payer', async (t) => {
  const f = await setup(t)
  const w = await f.boot()
  const other = await f.boot({ executor: 'workflow' })
  const refs = await Promise.all([w.rpc.run(request, 'R1'), other.rpc.run(request, 'R2')])
  assert.notEqual(refs[0].id, refs[1].id)
  assert.equal(f.charges().length, 1)
  await w.advance(start + minute)
  await w.advance(start + 2 * minute)
  const a = await f.action('R1'),
    b = await f.action('R2')
  assert.equal(a.state, 'waiting')
  assert.equal(b.state, 'waiting')
  assert.deepEqual(a.judgment, b.judgment)
  assert.equal(a.computation.units + b.computation.units, 1)
  assert.equal(a.remaining.units + b.remaining.units, 1)
  assert.equal(f.charges().length, 1)
})

test('conflicting computation evidence blocks replay and effects without blocking healthy work', async (t) => {
  const f = await setup(t)
  const w = await f.boot()
  await w.submit('R1', input, computation)
  await w.submit('R2', input, computation)
  await w.submit('R3', input)
  const a = await f.action('R1')
  await f.change('Action', 'R2', { computation: { ...a.computation } })
  assert.equal((await w.rpc.replay('R2')).state, 'contradiction')
  await f.change('Computation', a.computation.id, { judgment: { ...a.judgment, confidence: 0.01 } })
  assert.equal((await w.rpc.replay('R1')).state, 'contradiction')
  await w.advance(due)
  await w.advance(due + minute)
  assert.deepEqual([(await f.action('R1')).state, (await f.action('R2')).state], ['held', 'held'])
  const history = await f.history()
  assert.deepEqual(
    history.filter((r) => r.type === 'Task').map((r) => r.id),
    ['reconnect/O7/R3']
  )
  assert.equal(f.charges().length, 2)
})

test('one Cap’n Web batch reserves sixteen independent Actions with one payment', async (t) => {
  const f = await setup(t)
  const w = await f.boot()
  const before = await w.stats()
  const keys = Array.from({ length: 16 }, (_, i) => 'R' + (i + 1))
  const refs = await Promise.all(keys.map((key) => w.rpc.run(request, key)))
  const admitted = await w.stats()
  const delta = (a, b) => ({
    rpcBatches: b.batches - a.batches,
    ownerRequests: b.ownerCalls - a.ownerCalls,
    ownerWrites: b.ownerBatches - a.ownerBatches,
    readBatches: b.ownerReads - a.ownerReads,
    providerLookups: b.lookups - a.lookups,
  })
  t.diagnostic(JSON.stringify({ admission: delta(before, admitted) }))
  assert.equal(new Set(refs.map((r) => r.id)).size, 16)
  assert.equal(admitted.batches - before.batches, 1)
  assert.equal(admitted.ownerBatches - before.ownerBatches, 2)
  const batched = admitted.ownerReads > before.ownerReads
  assert.equal(admitted.ownerCalls - before.ownerCalls, batched ? 5 : 27)
  assert.equal(f.charges().length, 1)
  assert.ok(refs.every((r) => r.state === 'waiting'))
  await w.stop()
  await f.restart()
  const fresh = await f.boot({ now: due })
  const done = await fresh.advance(due + minute)
  t.diagnostic(
    JSON.stringify({
      coldTaskWindow: delta({ batches: 0, ownerCalls: 0, ownerBatches: 0, ownerReads: 0, lookups: 0 }, done),
    })
  )
  assert.equal(done.lookups, 0)
  assert.equal(done.ownerBatches, 1)
  assert.equal(done.ownerCalls, batched ? 8 : 26)
  assert.equal(done.reads, 1)
  const history = await f.history()
  const tasks = history.filter((r) => r.type === 'Task')
  assert.equal(new Set(tasks.map((r) => r.data.action)).size, 16)
  assert.equal(new Set(tasks.map((r) => r.act)).size, 1)
  assert.equal(tasks.length, 16)
  const retry = await Promise.all(keys.map((key) => fresh.rpc.run(request, key)))
  assert.deepEqual(
    retry.map((r) => r.id),
    refs.map((r) => r.id)
  )
  assert.ok(retry.every((r) => r.state === 'task'))
  assert.deepEqual(await f.history(), history)
  assert.equal(f.charges().length, 1)
})

test('a burst killed after payment recovers every Action with one receipt lookup', async (t) => {
  const f = await setup(t)
  const first = await f.boot({ fault: 'after-charge' })
  const keys = Array.from({ length: 16 }, (_, i) => 'R' + (i + 1))
  const replies = await Promise.allSettled(keys.map((key) => first.rpc.run(request, key)))
  assert.equal(await first.exit, 'SIGKILL')
  assert.ok(replies.every((reply) => reply.status === 'rejected'))
  assert.equal(f.charges().length, 1)
  assert.equal((await f.get('Pending', 'index')).items.length, 16)
  await f.restart()
  await f.change('Defaults', 'sales', { model: 'model@2', artifact: program('follow-up@2') })
  const w = await f.boot({ now: start + minute, executor: 'workflow', fault: 'duplicate-roll' })
  const repaired = await w.advance(start + 2 * minute)
  assert.equal(repaired.lookups, 1)
  assert.equal(repaired.ownerBatches, 1)
  assert.equal(repaired.accepted, 16)
  const waiting = await Promise.all(keys.map((key) => f.action(key)))
  assert.ok(
    waiting.every(
      (a) =>
        a.state === 'waiting' &&
        a.judgment.attempt === f.charges()[0].attempt &&
        a.judgment.model === 'model@1'
    )
  )
  assert.equal(
    waiting.reduce((sum, a) => sum + a.computation.units, 0),
    1
  )
  await w.advance(due)
  await f.change('Opportunity', 'O7', { closed: true, revision: 2 })
  const done = await w.advance(due + minute)
  assert.equal(done.lookups, 1)
  assert.equal(done.reads, 1)
  const history = await f.history()
  assert.equal(history.filter((r) => r.type === 'Task').length, 0)
  assert.equal(history.filter((r) => r.type === 'Action' && r.data.state === 'suppressed').length, 16)
  assert.equal((await w.rpc.replay('R2')).state, 'suppressed')
  assert.deepEqual(await f.history(), history)
  assert.equal(f.charges().length, 1)
})
