import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fixture, start, hop, due, day, input } from './fixture.mjs'

test('sixteen Actions with one deadline share alarms and retain independent receipts', async (t) => {
  const f = await fixture(t)
  const w = await f.boot({ executor: 'workflow' })
  const n = 16
  const refs = []
  for (let i = 1; i <= n; i++) refs.push(await w.submit('R' + i, input))
  assert.equal(new Set(refs.map((ref) => ref.id)).size, n)
  assert.equal((await f.get('Pending', 'index')).items.length, n)
  const registered = await w.advance(start)
  const first = await w.advance(hop)
  await f.change('Opportunity', 'O7', { owner: 'Jo', revision: 2 })
  const last = await w.advance(due)
  const writes = [registered, first, last].map((s) => s.timerWrites)
  const history = await f.history()
  const tasks = history.filter((row) => row.type === 'Task')
  const decisions = history.filter((row) => row.type === 'Action' && row.data.receipt)
  assert.equal(last.alarms, 2)
  assert.equal(last.accepted, 2 * n)
  assert.equal(last.reads, n)
  assert.equal(new Set(f.charges().map((row) => row.attempt)).size, n)
  assert.equal(f.charges().length, n)
  assert.equal(tasks.length, n)
  assert.equal(decisions.length, n)
  for (const ref of refs) {
    const decision = decisions.find((row) => row.data.id === ref.id)
    const task = tasks.find((row) => row.data.action === ref.id)
    assert.equal(task.act, decision.act)
    assert.equal(task.id, decision.data.receipt)
    assert.equal(task.data.assignee, 'Jo')
    assert.equal(decision.data.remaining.tasks, 0)
  }
  assert.deepEqual(writes, [1, 2, 3]) // initial registration, day 365 replacement, cancellation
  t.diagnostic(
    JSON.stringify({
      actions: n,
      writes,
      alarmCallbacks: last.alarms,
      ownerVersions: history.length,
      judgments: f.charges().length,
      tasks: tasks.length,
    })
  )
})

test('a later wait still wakes when the earliest Action moves beyond it', async (t) => {
  const f = await fixture(t)
  const w = await f.boot({ executor: 'workflow' })
  await w.submit('R4', input)
  await w.advance(start + day)
  await w.submit('R5', input)
  const first = await w.advance(hop)
  assert.deepEqual([first.accepted, first.next], [1, hop + day])
  assert.equal((await w.advance(hop + day - 1)).accepted, 1)
  const middle = await w.advance(hop + day)
  assert.deepEqual([middle.accepted, middle.next], [2, due])
  const final = await w.advance(due)
  assert.deepEqual([final.alarms, final.accepted, final.armed], [3, 4, false])
  assert.equal((await f.history()).filter((row) => row.type === 'Task').length, 2)
})
