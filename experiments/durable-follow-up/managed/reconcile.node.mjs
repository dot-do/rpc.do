import assert from 'node:assert/strict'
import { test } from 'node:test'
import { due, fixture, hop, input } from './fixture.mjs'

const persistent = { executor: 'workflow', reuseEngine: true }

async function checkEffects(f, keys, refs) {
  const tasks = (await f.history()).filter((row) => row.type === 'Task')
  assert.equal(tasks.length, keys.length)
  assert.deepEqual((await f.get('Pending', 'index')).items, [])
  const bills = f.charges()
  assert.equal(bills.length, keys.length)
  for (const [i, key] of keys.entries()) {
    const a = await f.action(key)
    assert.equal(a.id, refs[i].id)
    assert.equal(a.state, 'task')
    assert.deepEqual(
      a.wakes.map((w) => w.accepted),
      [hop, due]
    )
    assert.deepEqual([a.remaining.units, a.remaining.tasks], [0, 0])
    assert.equal(a.receipt, 'reconnect/O7/' + key)
    assert.equal(tasks.find((row) => row.id === a.receipt)?.data.action, a.id)
    const attempt = 'North/' + a.id + '/ai.reconnectRequest#1/1'
    assert.equal(a.judgment.attempt, attempt)
    assert.deepEqual(
      bills.filter((b) => b.attempt === attempt),
      [{ attempt, model: 'model@1', cost: 1, note: input.note }]
    )
  }
}

for (const [now, expected] of [
  [hop, 1],
  [due, 0],
]) {
  const state = now === hop ? 'rescheduled' : 'completed'
  test('cold timer recovery after a local peer ' + state + ' the Action', async (t) => {
    const f = await fixture(t)
    const original = await f.boot(persistent)
    const ref = await original.submit('R4', input)
    assert.equal(ref.state, 'waiting')
    assert.equal((await f.action()).wait.at, hop)
    await original.stop()

    // Only the peer updates the owner. The original journal still says day 365.
    const peer = await f.boot({ executor: 'local' })
    assert.equal((await peer.advance(hop)).accepted, 1)
    if (now === due) assert.equal((await peer.advance(due)).accepted, 2)
    await peer.stop()
    const before = await f.history()
    await f.restart()

    const restored = await f.boot({ ...persistent, now })
    const initial = await restored.advance(now)
    assert.deepEqual([initial.reopened, initial.alarms], [1, 0])
    assert.deepEqual([initial.deliveries, initial.accepted, initial.reads], [0, 0, 0])
    assert.deepEqual(await f.history(), before)
    const final = await restored.advance(due)
    assert.equal(final.alarms, expected)
    assert.deepEqual([final.deliveries, final.accepted, final.reads], [expected, expected, expected])
    if (now === due) assert.deepEqual(await f.history(), before)
    await checkEffects(f, ['R4'], [ref])
  })
}

test('one alarm drains both Actions at the same deadline with independent budgets', async (t) => {
  const f = await fixture(t)
  const worker = await f.boot(persistent)
  const keys = ['R4', 'R5']
  const refs = await Promise.all(keys.map((key) => worker.submit(key, input)))
  assert.deepEqual(refs.map((r) => r.id).sort(), ['A7', 'A8'])
  for (const [at, alarms] of [
    [hop, 1],
    [due, 2],
  ]) {
    const { items } = await f.get('Pending', 'index')
    assert.deepEqual(
      items.map((item) => [item.key, item.at]).sort(),
      keys.map((key) => [key, at])
    )
    const stats = await worker.advance(at)
    assert.equal(stats.alarms, alarms)
    assert.deepEqual([stats.deliveries, stats.accepted], [2 * alarms, 2 * alarms])
  }
  await checkEffects(f, keys, refs)
})
