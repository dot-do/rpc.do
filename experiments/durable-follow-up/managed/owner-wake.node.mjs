import assert from 'node:assert/strict'
import { test } from 'node:test'
import { artifact, start, due, hop, fixture, input } from './fixture.mjs'
import { program } from './program.mjs'

const minute = 60000
const plan = { artifact, input, computation: { policy: 'reconnect@1', variant: 'control' } }
const setup = (t) =>
  fixture(t, {
    delivery: 'pipeline',
    ownerWake: true,
    defaults: { computation: 'reconnect@1', freshness: 'edition-1' },
    grant: { allowReuse: true },
  })
const batch = (w, n) => Promise.all(Array.from({ length: n }, (_, i) => w.rpc.run(plan, 'R' + i)))

test('after an owner commit a dead worker can lose the reply and replay the same window', async (t) => {
  const f = await setup(t)
  const w = await f.boot({ fault: 'after-commit' })
  const refs = await batch(w, 3)
  await w.advance(due)
  await assert.rejects(w.advance(due + minute))
  assert.equal(await w.exit, 'SIGKILL')
  const committed = await f.history()
  const tasks = committed.filter((r) => r.type === 'Task')
  assert.equal(tasks.length, 3)
  assert.equal(new Set(tasks.map((r) => r.act)).size, 1)
  await f.restart()
  const next = await f.boot({ now: due + minute, executor: 'workflow' })
  const stats = await next.stats()
  assert.equal(stats.ownerWakes, 1)
  assert.equal(stats.accepted, 0)
  assert.equal(stats.rolls, 1)
  for (const [i, ref] of refs.entries())
    assert.deepEqual(await next.rpc.replay('R' + i), { id: ref.id, rev: 'follow-up@1', state: 'task' })
  assert.equal(f.charges().length, 1)
  assert.deepEqual(await f.history(), committed)
})

test('late duplicate owner RPCs after day 365 preserve the final 29-day wait and one outcome', async (t) => {
  const f = await setup(t)
  const w = await f.boot()
  await batch(w, 2)
  await w.stop()
  await f.restart()
  await f.change('Defaults', 'sales', { artifact: program('follow-up@2'), model: 'model@2' })
  assert.deepEqual(await f.observe().wake(hop - 1), { accepted: 0, more: false })
  const atHop = await Promise.all([f.observe().wake(hop), f.observe().wake(hop)])
  assert.equal(
    atHop.reduce((n, r) => n + r.accepted, 0),
    2
  )
  const a = await f.action('R0')
  assert.equal(a.wait.at, due)
  assert.equal(a.wakes.length, 1)
  assert.equal(a.remaining.units, 0)
  await f.change('Opportunity', 'O7', { owner: 'Jo', revision: 2 })
  await f.restart()
  const second = await f.boot({ now: due, fault: 'duplicate-roll' })
  const stats = await second.advance(due + minute)
  assert.deepEqual([stats.ownerWakes, stats.rolls, stats.accepted], [1, 2, 2])
  const history = await f.history()
  const tasks = history.filter((r) => r.type === 'Task')
  assert.deepEqual(
    tasks.map((r) => r.data.assignee),
    ['Jo', 'Jo']
  )
  assert.equal((await f.action('R0')).wakes.length, 2)
  assert.equal((await f.action('R0')).judgment.model, 'model@1')
  assert.equal((await second.rpc.replay('R0')).state, 'task')
  assert.equal(f.charges().length, 1)
  assert.deepEqual(await f.history(), history)
})

test('one owner decision is bounded to sixteen and a later group observes revocation', async (t) => {
  const f = await setup(t)
  const w = await f.boot()
  await batch(w, 17)
  await w.advance(due)
  const first = await w.advance(due + minute)
  assert.deepEqual([first.accepted, first.sends], [16, 2])
  const { items } = await f.get('Pending', 'index')
  assert.equal(items.length, 1)
  await f.change('Grant', 'sales', { allowReuse: false, revision: 2 })
  const final = await w.advance(due + 2 * minute)
  assert.equal(final.accepted, 17)
  assert.equal(final.ownerWakes, 2)
  const last = await f.action(items[0].key)
  assert.equal(last.state, 'denied')
  assert.equal(last.observation, undefined)
  assert.equal((await f.history()).filter((r) => r.type === 'Task').length, 16)
  assert.equal(f.charges().length, 1)
})

test('missing output falls back at five minutes and rechecks task limits', async (t) => {
  const f = await setup(t)
  const w = await f.boot({ fault: 'drop-roll' })
  await batch(w, 2)
  await w.advance(due)
  assert.equal((await w.advance(due + 5 * minute - 1)).ownerWakes, 0)
  await f.change('Grant', 'sales', { revision: 2, tasks: 0 })
  const stats = await w.advance(due + 5 * minute)
  assert.deepEqual([stats.ownerWakes, stats.fallbacks, stats.accepted], [1, 1, 2])
  for (const key of ['R0', 'R1']) assert.equal((await f.action(key)).state, 'exhausted')
  assert.equal(
    (await f.history()).some((r) => r.type === 'Task'),
    false
  )
})

test('a receipt remains external after the provider charge, then the owner resumes its pinned result', async (t) => {
  const f = await setup(t)
  const w = await f.boot({ fault: 'after-charge' })
  await assert.rejects(batch(w, 4))
  assert.equal(await w.exit, 'SIGKILL')
  await f.restart()
  const next = await f.boot({ now: start + minute })
  const restored = await next.advance(start + 2 * minute)
  assert.deepEqual([restored.lookups, restored.accepted], [1, 4])
  assert.equal((await f.action('R0')).state, 'waiting')
  await next.advance(due)
  const done = await next.advance(due + minute)
  assert.equal(done.lookups, 1)
  assert.equal(done.accepted, 8)
  assert.equal((await f.history()).filter((r) => r.type === 'Task').length, 4)
  assert.equal(f.charges().length, 1)
})

test('a queued whole-Action findOrCreate starts in the executor and finishes once at its owner', async (t) => {
  const f = await setup(t)
  await f.change('Defaults', 'sales', { reuse: 'review@1' })
  const w = await f.boot()
  const refs = await Promise.all(Array.from({ length: 4 }, () => w.rpc.findOrCreate({ artifact, input })))
  const { key } = refs[0]
  assert.equal(new Set(refs.map((ref) => ref.id)).size, 1)
  await w.advance(start)
  await w.advance(start + minute)
  assert.equal((await f.action(key)).state, 'waiting')
  await w.advance(due)
  await w.advance(due + minute)
  assert.equal((await w.rpc.replay(key)).state, 'task')
  assert.equal((await f.history()).filter((r) => r.type === 'Task').length, 1)
  assert.equal(f.charges().length, 1)
})

test('an earlier external start is serviced before a later group of local waits', async (t) => {
  const f = await setup(t)
  await f.change('Defaults', 'sales', { reuse: 'review@1' })
  const w = await f.boot()
  const { key } = await w.rpc.findOrCreate({ artifact, input })
  await batch(w, 2)
  await w.advance(due)
  const first = await w.advance(due + minute)
  assert.equal((await f.action(key)).state, 'task')
  assert.equal((await f.action('R0')).state, 'waiting')
  assert.equal(first.accepted, 1)
  assert.equal(first.sends, 2)
  const second = await w.advance(due + 2 * minute)
  assert.equal(second.accepted, 3)
  assert.equal(f.charges().length, 2)
  assert.equal((await f.history()).filter((r) => r.type === 'Task').length, 3)
})

test('large distinct opportunities are retried in smaller whole-Action groups before writing', async (t) => {
  const f = await setup(t)
  const w = await f.boot()
  const requests = []
  for (let i = 0; i < 16; i++) {
    const id = 'O' + i
    await f.change('Opportunity', id, {
      id,
      revision: 1,
      owner: 'Jo',
      closed: false,
      contactAllowed: true,
      details: 'x'.repeat(70 * 1024),
    })
    requests.push({ ...plan, input: { ...input, id } })
  }
  await Promise.all(requests.map((request, i) => w.rpc.run(request, 'R' + i)))
  await w.advance(due)
  const first = await w.advance(due + minute)
  assert.ok(first.accepted > 0 && first.accepted < 16)
  let result = first
  for (let n = 2; n <= 16 && result.accepted < 16; n++) result = await w.advance(due + n * minute)
  assert.equal(result.accepted, 16)
  const history = await f.history()
  const tasks = history.filter((row) => row.type === 'Task')
  assert.equal(tasks.length, 16)
  assert.equal(new Set(tasks.map((r) => r.id)).size, 16)
  assert.equal(f.charges().length, 16)
})

test('a failed response in a mixed payment batch leaves its own charge fenced', async (t) => {
  const f = await setup(t)
  const w = await f.boot()
  const changed = { ...plan, input: { ...input, note: 'lost reply' } }
  const results = await Promise.all([w.rpc.run(plan, 'R1'), w.rpc.run(changed, 'R2'), w.rpc.run(plan, 'R3')])
  assert.deepEqual(
    results.map((r) => r.state),
    ['waiting', 'uncertain', 'waiting']
  )
  assert.equal(f.charges().length, 2)
  await w.advance(start + minute)
  const repaired = await w.advance(start + 2 * minute)
  assert.equal(repaired.lookups, 1)
  assert.equal((await w.rpc.replay('R2')).state, 'review')
  assert.equal(f.charges().length, 2)
})

test('the outer executor can resume a wait last advanced inside the owner', async (t) => {
  const f = await setup(t)
  const w = await f.boot()
  await batch(w, 2)
  await w.advance(hop)
  assert.equal((await w.advance(hop + minute)).ownerWakes, 1)
  await w.stop()
  await f.restart()
  const old = await f.boot({ now: due, ownerWake: false })
  const stats = await old.advance(due + minute)
  assert.deepEqual([stats.ownerWakes, stats.accepted], [0, 2])
  assert.equal((await old.rpc.replay('R0')).state, 'task')
  assert.equal(f.charges().length, 1)
})

for (const [reason, limits] of [
  ['deadline', { expires: due }],
  ['steps', { steps: 1 }],
]) {
  test('the owner enforces a reduced ' + reason + ' limit before reading the opportunity', async (t) => {
    const f = await setup(t)
    const w = await f.boot()
    await batch(w, 2)
    await w.advance(due)
    await f.change('Grant', 'sales', { revision: 2, ...limits })
    await w.advance(due + minute)
    for (const key of ['R0', 'R1']) {
      const a = await f.action(key)
      assert.equal(a.state, 'exhausted')
      assert.equal(a.grantRevision, 2)
      assert.equal(a.observation, undefined)
    }
    assert.equal(
      (await f.history()).some((r) => r.type === 'Task'),
      false
    )
    assert.equal(f.charges().length, 1)
  })
}
