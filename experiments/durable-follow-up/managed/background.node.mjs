import assert from 'node:assert/strict'
import { test } from 'node:test'
import { artifact, due, fixture, input, start } from './fixture.mjs'

const minute = 60_000

async function background(t, fault) {
  const f = await fixture(t, {
    delivery: 'pipeline',
    defaults: { reuse: 'review@1' },
    grant: { allowReuse: true },
  })
  const w = await f.boot({ executor: 'workflow', fault })
  const review = (request = input) => w.rpc.findOrCreate({ artifact, input: request })
  return { f, w, review }
}

test('32 concurrent review requests share one queued Action, judgment and task', async (t) => {
  const { f, w, review } = await background(t)
  const refs = await Promise.all(Array.from({ length: 32 }, () => review()))
  const { key, id } = refs[0]
  assert.match(key, /^F[0-9a-f]{64}$/)
  assert.equal(refs.filter((r) => r.match === 'created').length, 1)
  assert.equal(refs.filter((r) => r.match === 'found').length, 31)
  assert.ok(refs.every((r) => r.key === key && r.id === id && r.state === 'queued'))
  const initial = (await f.history()).filter((row) => row.type === 'Action')
  assert.deepEqual(
    initial.map((row) => [row.id, row.data.id, row.data.state]),
    [[key, id, 'queued']]
  )
  assert.deepEqual(f.charges(), [])

  assert.equal((await w.advance(start)).sends, 1)
  assert.deepEqual(f.charges(), [])
  await w.advance(start + minute)
  const waiting = await f.action(key)
  assert.deepEqual([waiting.state, waiting.due, waiting.judgment.evidence], ['waiting', due, input.note])
  assert.deepEqual(f.charges(), [{ attempt: waiting.attempt, model: 'model@1', note: input.note, cost: 1 }])
  const joined = await review()
  assert.deepEqual([joined.match, joined.key, joined.id, joined.state], ['found', key, id, 'waiting'])

  await w.advance(due)
  assert.equal(
    (await f.history()).some((row) => row.type === 'Task'),
    false
  )
  await w.advance(due + minute)
  const history = await f.history()
  const tasks = history.filter((row) => row.type === 'Task')
  assert.deepEqual(
    tasks.map((row) => row.data.action),
    [id]
  )
  assert.equal(tasks[0].id, (await f.action(key)).receipt)
  assert.deepEqual(await w.rpc.replay(key), { state: 'task', id, rev: 'follow-up@1' })
  assert.deepEqual(await f.history(), history)
  assert.equal(f.charges().length, 1)

  const deliberate = await w.submit('R4', input)
  assert.notEqual(deliberate.id, id)
  assert.equal((await f.action('R4')).id, deliberate.id)
  assert.equal((await f.action(key)).id, id)
  assert.equal(f.charges().length, 2)
})

for (const [patch, state] of [
  [{ allowReuse: false }, 'denied'],
  [{ units: 0 }, 'exhausted'],
  [{ steps: 0 }, 'exhausted'],
]) {
  test('a pending review is ' + state + ' at consumption with ' + JSON.stringify(patch), async (t) => {
    const { f, w, review } = await background(t)
    const { key } = await review()
    assert.equal((await f.action(key)).state, 'queued')
    assert.equal((await w.advance(start)).sends, 1)
    await f.change('Grant', 'sales', { revision: 2, ...patch })
    await w.advance(start + minute)
    assert.equal((await f.action(key)).state, state)
    if (state === 'denied') assert.equal((await review()).state, 'denied')
    assert.deepEqual(f.charges(), [])
    assert.equal(
      (await f.history()).some((row) => row.type === 'Task'),
      false
    )
  })
}

test('changing the source revision or model queues an independent review', async (t) => {
  const { f, review } = await background(t)
  const revised = { ...input, revision: input.revision + 1 }
  const original = await review()
  const changedSource = await review(revised)
  await f.change('Defaults', 'sales', { model: 'model@2' })
  const changedModel = await review()
  const refs = [original, changedSource, changedModel]
  assert.ok(refs.every((r) => r.match === 'created' && r.state === 'queued'))
  assert.equal(new Set(refs.map((r) => r.key)).size, 3)
  assert.equal(new Set(refs.map((r) => r.id)).size, 3)
  const records = await Promise.all(refs.map((r) => f.action(r.key)))
  assert.deepEqual(
    records.map((a) => [a.input.revision, a.model]),
    [
      [input.revision, 'model@1'],
      [revised.revision, 'model@1'],
      [input.revision, 'model@2'],
    ]
  )
  assert.deepEqual(f.charges(), [])
})

test('a paid queued review recovers the original receipt without another client submission', async (t) => {
  const { f, w, review } = await background(t, 'after-charge')
  const { key } = await review()
  await w.advance(start)
  await assert.rejects(w.advance(start + minute))
  assert.equal(await w.exit, 'SIGKILL')
  assert.equal((await f.action(key)).state, 'reserved')
  assert.equal(f.charges().length, 1)
  await f.restart()
  await f.change('Defaults', 'sales', { model: 'model@2' })
  // Recovery also works on the original tree reader.
  const next = await f.boot({ now: start + minute, executor: 'local' })
  assert.equal((await next.advance(start + minute)).lookups, 1)
  const a = await f.action(key)
  assert.equal(a.state, 'waiting')
  assert.equal(a.judgment.model, 'model@1')
  assert.equal(a.remaining.units, 0)
  await next.advance(due)
  await next.advance(due + minute)
  assert.equal((await next.rpc.replay(key)).state, 'task')
  assert.equal(f.charges().length, 1)
})
