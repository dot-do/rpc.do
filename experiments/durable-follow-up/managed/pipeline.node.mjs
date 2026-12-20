import assert from 'node:assert/strict'
import { test } from 'node:test'
import { due, fixture, hop, input } from './fixture.mjs'

const minute = 60_000
const delivery = 'pipeline'

async function boot(f, options) {
  const w = await f.boot({ executor: 'workflow', ...options })
  assert.equal((await w.rpc.capabilities()).delivery, delivery)
  return w
}

// Counts are cumulative per worker. The observer only supplies business time.
async function sweep(w, at, expected) {
  const { sends, rolls, fallbacks, accepted, reads } = await w.advance(at)
  assert.deepEqual(
    { sends, rolls, fallbacks, accepted, reads },
    { sends: 0, rolls: 0, fallbacks: 0, accepted: 0, reads: 0, ...expected },
    new Date(at).toISOString()
  )
}

const tasks = async (f) => (await f.history()).filter((row) => row.type === 'Task')
const pending = async (f) => (await f.get('Pending', 'index')).items

test('four Actions share one notice per deadline and tolerate duplicate R2 files', async (t) => {
  const f = await fixture(t, { delivery })
  const w = await boot(f, { fault: 'duplicate-roll' })
  const keys = ['R4', 'R5', 'R6', 'R7']
  const ids = []
  for (const key of keys) ids.push((await w.submit(key, input)).id)
  assert.equal(new Set(ids).size, 4)
  await sweep(w, hop, { sends: 1 })
  await sweep(w, hop + minute - 1, { sends: 1 })
  const first = { sends: 1, rolls: 2, accepted: 4 }
  await sweep(w, hop + minute, first)
  assert.deepEqual(
    (await pending(f)).map((item) => item.at),
    [due, due, due, due]
  )

  // No decision is authorized by the notice. The owner and allowance change
  // between sending and consuming the final batch.
  await f.change('Grant', 'sales', { revision: 2, tasks: 0 })
  await sweep(w, due, { ...first, sends: 2 })
  await f.change('Opportunity', 'O7', { revision: 2, owner: 'Jo' })
  await f.change('Grant', 'sales', { revision: 3, tasks: 1 })
  await sweep(w, due + minute - 1, { ...first, sends: 2 })
  assert.deepEqual(await tasks(f), [])
  const final = { sends: 2, rolls: 4, accepted: 8, reads: 4 }
  await sweep(w, due + minute, final)
  await sweep(w, due + 5 * minute, final)

  const history = await f.history()
  const writes = history.filter((row) => row.type === 'Task')
  const bills = f.charges()
  assert.equal(writes.length, 4)
  assert.equal(bills.length, 4)
  assert.deepEqual(await pending(f), [])
  for (const [i, key] of keys.entries()) {
    const a = await f.action(key)
    const id = ids[i]
    const attempt = 'North/' + id + '/ai.reconnectRequest#1/1'
    assert.deepEqual([a.id, a.state, a.grantRevision, a.observation.revision], [id, 'task', 3, 2])
    assert.deepEqual(
      a.wakes.map((wake) => wake.accepted),
      [hop + minute, due + minute]
    )
    assert.deepEqual([a.remaining.units, a.remaining.tasks], [0, 0])
    assert.equal(a.judgment.attempt, attempt)
    assert.deepEqual(
      bills.filter((bill) => bill.attempt === attempt),
      [{ attempt, model: 'model@1', cost: 1, note: input.note }]
    )
    assert.equal(a.effect, 'North/' + id + '/tasks.findOrCreate#1/1')
    assert.equal(a.receipt, 'reconnect/O7/' + key)
    const write = writes.find((row) => row.id === a.receipt)
    assert.equal(write.act, history.findLast((row) => row.type === 'Action' && row.id === key).act)
    assert.deepEqual(write.data, {
      id: a.receipt,
      action: id,
      opportunity: 'O7',
      assignee: 'Jo',
      evidence: input.note,
    })
  }
})

test('an unacknowledged batch resumes after the first commit and rechecks authority', async (t) => {
  const f = await fixture(t, { delivery })
  const first = await boot(f, { fault: 'after-commit' })
  for (const key of ['R4', 'R5']) await first.submit(key, input)
  await sweep(first, due, { sends: 1 })
  assert.deepEqual(await tasks(f), [])
  await assert.rejects(first.advance(due + minute))
  assert.equal(await first.exit, 'SIGKILL')
  await f.restart()

  const before = await tasks(f)
  const remaining = await pending(f)
  assert.equal(before.length, 1)
  assert.equal(remaining.length, 1)
  const key = remaining[0].key
  assert.notEqual((await f.action(key)).id, before[0].data.action)
  await f.change('Grant', 'sales', { revision: 2, execute: false })
  const next = await boot(f, { now: due + minute })
  await sweep(next, due + minute, { rolls: 1, accepted: 1 })
  await sweep(next, due + 5 * minute, { rolls: 1, accepted: 1 })
  const denied = await f.action(key)
  assert.deepEqual([denied.state, denied.grantRevision, denied.remaining.tasks], ['denied', 2, 1])
  assert.equal(denied.observation, undefined)
  assert.deepEqual(await pending(f), [])
  assert.deepEqual(await tasks(f), before)
  assert.equal(f.charges().length, 2)
})

test('a missing roll triggers one late wake and the next batch honors a new opt-out', async (t) => {
  const f = await fixture(t, { delivery })
  const first = await boot(f, { fault: 'drop-roll' })
  await first.submit('R4', input)
  await sweep(first, hop, { sends: 1 })
  const late = hop + 5 * minute
  await sweep(first, late - 1, { sends: 1 })
  await first.stop()
  await f.restart()

  const next = await boot(f, { now: late })
  await sweep(next, late, { fallbacks: 1, accepted: 1 })
  assert.equal((await f.action()).wait.at, due)
  await sweep(next, due, { sends: 1, fallbacks: 1, accepted: 1 })
  await f.change('Opportunity', 'O7', { revision: 2, contactAllowed: false })
  await sweep(next, due + minute, { sends: 1, rolls: 1, fallbacks: 1, accepted: 2, reads: 1 })
  const a = await f.action()
  assert.deepEqual(
    a.wakes.map((wake) => wake.accepted),
    [late, due + minute]
  )
  assert.deepEqual([a.state, a.observation.revision, a.observation.contactAllowed], ['suppressed', 2, false])
  assert.equal((await next.rpc.replay('R4')).state, 'suppressed')
  assert.deepEqual(await pending(f), [])
  assert.deepEqual(await tasks(f), [])
  assert.equal(f.charges().length, 1)
})

test('an unreadable file cannot prevent fallback or cause an early effect', async (t) => {
  const f = await fixture(t, { delivery })
  const w = await boot(f, { fault: 'bad-roll' })
  await w.submit('R4', input)
  await w.advance(due)
  assert.equal((await w.advance(due + minute)).rejected, 1)
  assert.equal((await w.advance(due + 5 * minute - 1)).accepted, 0)
  const late = await w.advance(due + 5 * minute)
  assert.deepEqual([late.fallbacks, late.accepted, late.reads], [1, 1, 1])
  assert.equal((await tasks(f)).length, 1)
  assert.equal(f.charges().length, 1)
})
