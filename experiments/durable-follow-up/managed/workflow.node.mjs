import assert from 'node:assert/strict'
import { test } from 'node:test'
import { due, fixture, hop, input, start } from './fixture.mjs'

const executor = 'workflow'
const persistent = { executor, reuseEngine: true }

test('cold ai-workflows timers reopen twice and tolerate a missing reader in between', async (t) => {
  const f = await fixture(t)
  const w = await f.boot(persistent)
  assert.equal((await w.submit('R4', input)).state, 'waiting')
  const initial = await w.advance(start)
  assert.deepEqual([initial.alarms, initial.armed, initial.next], [0, true, hop])
  await w.stop()
  await f.restart()

  const before = await f.history()
  const offline = await f.boot({ ...persistent, reader: false, now: hop })
  assert.equal((await offline.rpc.replay('R4')).state, 'missing-reader')
  assert.equal((await offline.advance(hop)).deliveries, 0)
  assert.deepEqual(await f.history(), before)
  await offline.stop()

  const middle = await f.boot({ ...persistent, now: hop })
  const first = await middle.advance(hop)
  assert.equal(first.reopened, 1)
  assert.equal(first.accepted, 1)
  assert.deepEqual([first.alarms, first.armed, first.next], [1, true, due])
  await middle.stop()
  await f.restart()
  const last = await f.boot({ ...persistent, now: hop })
  const final = await last.advance(due)
  assert.equal(final.reopened, 1)
  assert.deepEqual([final.alarms, final.armed, final.next], [1, false, null])
  assert.equal((await last.rpc.replay('R4')).state, 'task')
  assert.equal((await f.history()).filter((row) => row.type === 'Task').length, 1)
  assert.equal(f.charges().length, 1)
  t.diagnostic(
    JSON.stringify({
      deadlines: [initial, first, final].map((s) => s.next),
      reopens: first.reopened + final.reopened,
    })
  )
})

test('a paid judgment lost before acknowledgment is recovered by receipt only', async (t) => {
  const f = await fixture(t)
  const first = await f.boot({ executor, fault: 'after-charge' })
  await assert.rejects(first.submit('R4', input))
  assert.equal(await first.exit, 'SIGKILL')
  const a = await f.action()
  assert.equal(a.state, 'reserved')
  assert.equal(a.remaining.units, 0)
  assert.equal(f.charges().length, 1)
  await f.restart()
  await f.change('Defaults', 'sales', { model: 'model@2' })
  const next = await f.boot({ executor })
  await f.change('Grant', 'sales', { execute: false })
  assert.equal((await next.submit('R4', input)).state, 'denied')
  assert.equal((await next.advance(start)).lookups, 0)
  await f.change('Grant', 'sales', { execute: true })
  const before = await f.history()
  assert.equal((await next.rpc.replay('R4')).state, 'inconclusive')
  assert.deepEqual(await f.history(), before)
  assert.equal((await next.advance(start)).lookups, 0)
  assert.equal((await next.submit('R4', input)).state, 'waiting')
  assert.equal((await f.action()).judgment.model, 'model@1')
  const result = await next.advance(due)
  assert.equal(result.lookups, 1)
  assert.equal((await next.rpc.replay('R4')).state, 'task')
  assert.equal(f.charges().length, 1)
})

test('the alarm executor can reconcile an uncertain local receipt after a lost provider reply', async (t) => {
  const f = await fixture(t)
  const w = await f.boot()
  const lost = { ...input, note: 'lost reply' }
  assert.equal((await w.submit('R4', lost)).state, 'uncertain')
  await w.stop()
  const next = await f.boot({ executor })
  assert.equal((await next.submit('R4', lost)).state, 'review')
  assert.equal((await next.advance(start)).lookups, 1)
  assert.equal((await next.rpc.replay('R4')).state, 'review')
  assert.equal(f.charges().length, 1)
})

test('a live worker repairs a lost alarm from the checkpoint without another submission', async (t) => {
  const f = await fixture(t)
  const w = await f.boot({ executor, fault: 'lost-alarm' })
  assert.equal((await w.submit('R4', input)).state, 'waiting')
  const registered = await w.advance(hop - 1)
  assert.deepEqual(
    [registered.repairs, registered.alarms, registered.armed, registered.next],
    [1, 0, true, hop]
  )
  assert.equal((await w.advance(hop)).alarms, 1)
  assert.equal((await w.advance(due)).alarms, 2)
  assert.equal((await f.action()).state, 'task')
  assert.equal(f.charges().length, 1)
})
