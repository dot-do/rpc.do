import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { artifact, day, due, fixture, hop, input, start } from './fixture.mjs'
import { program } from './program.mjs'
import { bind, client } from './client.mjs'

const verifier = resolve(process.env.PRIMITIVES, 'packages/digital-specs/src/verify.mjs')
const { verify } = await import(pathToFileURL(verifier).href)
const replacement = { artifact: program('follow-up@2'), model: 'model@2' }
const tasks = async (f) => (await f.history()).filter((row) => row.type === 'Task')

test('lost submission reply, SIGKILL before registration, cold v4 restart and two competing schedulers', async (t) => {
  const f = await fixture(t)
  const first = await f.boot({ fault: 'before-registration' })
  await assert.rejects(first.submit('R4', input))
  assert.equal(await first.exit, 'SIGKILL')
  assert.equal((due - start) / day, 394)
  const stored = await f.action()
  assert.equal(stored.state, 'waiting')
  assert.equal(stored.due, due)
  assert.equal(stored.wait.at, hop)
  assert.equal(stored.remaining.units, 0)
  assert.equal(stored.judgment.evidence, input.note)
  assert.equal(stored.judgment.cost, 1)
  assert.equal(stored.judgment.model, 'model@1')
  assert.equal(stored.judgment.day, '2028-01-17')
  assert.deepEqual((await f.get('Pending', 'index')).items, [stored.wait])
  assert.equal(await f.get('Program', 'follow-up@1'), null)

  await f.restart()
  const second = await f.boot()
  await f.change('Defaults', 'sales', { ...replacement, mode: 'registered' })
  const retries = await Promise.all([
    second.rpc.run(f.pending('R4'), 'R4'),
    second.rpc.run({ artifact: null, input }, 'R4'),
  ])
  assert.deepEqual(
    retries.map((r) => [r.id, r.rev]),
    [
      ['A7', 'follow-up@1'],
      ['A7', 'follow-up@1'],
    ]
  )
  assert.equal((await second.advance(hop - 1)).deliveries, 0)
  assert.equal((await second.advance(hop)).accepted, 1)
  assert.equal((await f.action()).wait.at, due)
  await f.change('Opportunity', 'O7', { owner: 'Jo', revision: 2 })
  const competing = await f.boot({ now: hop })
  assert.equal((await second.advance(due - 1)).reads, 0)
  assert.deepEqual(await tasks(f), [])
  const [left, right] = await Promise.all([second.advance(due), competing.advance(due)])
  assert.ok(left.reads + right.reads >= 1)
  assert.equal(left.deliveries + right.deliveries, 3)
  assert.equal(left.accepted + right.accepted, 2)
  const a = await f.action()
  assert.equal(a.id, 'A7')
  assert.equal(a.artifact, artifact)
  assert.equal(a.state, 'task')
  assert.equal(a.admission, 'private')
  assert.deepEqual(
    a.wakes.map((w) => w.at),
    [hop, due]
  )
  assert.deepEqual(a.judgment, stored.judgment)
  assert.equal(a.remaining.tasks, 0)
  assert.ok(a.remaining.steps < stored.remaining.steps)
  assert.deepEqual((await f.get('Pending', 'index')).items, [])
  assert.deepEqual(
    (await tasks(f)).map((r) => r.data),
    [{ id: a.receipt, action: 'A7', opportunity: 'O7', evidence: input.note, assignee: 'Jo' }]
  )
  const before = await f.history()
  assert.deepEqual(await second.rpc.replay('R4'), { state: 'task', rev: 'follow-up@1', id: 'A7' })
  assert.deepEqual(await f.history(), before)
  // The portable verifier sees the owner journal and independent bill. The
  // application reader never selects its own acceptance criteria.
  const observed = {
    actions: [...new Set(before.filter((r) => r.type === 'Action').map((r) => r.data.id))],
    judgments: f.charges().map((r) => [r.model, r.cost]),
    tasks: before.filter((r) => r.type === 'Task').map((r) => [r.data.action, r.data.assignee]),
    wakes: a.wakes.map((w) => w.accepted),
    rev: a.rev,
  }
  const expected = {
    actions: ['A7'],
    judgments: [['model@1', 1]],
    tasks: [['A7', 'Jo']],
    wakes: [hop, due],
    rev: 'follow-up@1',
  }
  const id = 'North/R4'
  const verdict = verify({ claims: [{ id, expected }], observations: [{ id, actual: observed }] })
  assert.equal(verdict.status, 'pass')
  t.diagnostic(JSON.stringify({ id, ...observed, verification: verdict.status, attested: verdict.attested }))
  assert.deepEqual(f.charges(), [{ attempt: a.attempt, model: 'model@1', cost: 1, note: input.note }])
})

for (const [scenario, opportunity, grant, state, reads] of [
  ['closed', { closed: true }, {}, 'suppressed', 1],
  ['opted out', { contactAllowed: false }, {}, 'suppressed', 1],
  ['policy unknown', { contactAllowed: null }, {}, 'held', 1],
  ['read authority revoked', {}, { read: false }, 'denied', 0],
  ['indeterminate authority', {}, { execute: null }, 'denied', 0],
  ['invalid owner', { owner: 42 }, {}, 'held', 1],
  ['authority revoked', {}, { execute: false }, 'denied', 0],
  ['task allowance withdrawn', {}, { allowTask: false }, 'exhausted', 1],
  ['authority expired', {}, { expires: due }, 'exhausted', 0],
]) {
  test(scenario + ' in 2027 prevents a task after restart', async (t) => {
    const f = await fixture(t)
    const w = await f.boot()
    const refs = await Promise.all([1, 2, 3].map(() => w.submit('R4', input)))
    assert.deepEqual(
      refs.map((r) => r.id),
      ['A7', 'A7', 'A7']
    )
    assert.equal((await w.advance(hop)).batches, 2) // negotiation + one batch
    await w.stop()
    await f.change('Opportunity', 'O7', { revision: 2, ...opportunity })
    await f.change('Grant', 'sales', { revision: 2, ...grant })
    await f.change('Defaults', 'sales', replacement)
    const next = await f.boot({ now: hop })
    const stats = await next.advance(due)
    assert.equal(stats.accepted, 1)
    assert.equal(stats.reads, reads)
    const a = await f.action()
    assert.equal(a.state, state)
    assert.equal(a.grantRevision, 2)
    assert.equal(a.rev, 'follow-up@1')
    assert.equal(a.model, 'model@1')
    assert.deepEqual(await tasks(f), [])
    if (state === 'suppressed') {
      await f.change('Opportunity', 'O7', { revision: 3, closed: false, contactAllowed: true })
      const before = await f.history()
      assert.equal((await next.rpc.replay('R4')).state, state)
      assert.equal((await next.advance(due)).reads, reads)
      assert.deepEqual(await f.history(), before)
      await f.change('Action', 'R4', { observation: null })
      assert.equal((await next.rpc.replay('R4')).state, 'inconclusive')
    }
    assert.equal(f.charges().length, 1)
  })
}

test('only the authenticated target can admit an approved plan and registration is a distinct policy', async (t) => {
  const f = await fixture(t, { defaults: { mode: 'registered' } })
  const w = await f.boot()
  const unknown = client(w.url, 'invalid')
  await assert.rejects(async () => await unknown.run({ artifact, input }, 'R4'), /401/)
  await assert.rejects(async () => await unknown.replay('R4'), /401/)
  const corrupted = JSON.parse(artifact)
  corrupted.code.push(['return', ['call', 'sendEmail']])
  assert.equal((await w.rpc.run({ artifact: JSON.stringify(corrupted), input }, 'R4')).state, 'unsupported')
  assert.equal((await w.rpc.run({ artifact, input: { ...input, tenant: 'South' } }, 'R4')).state, 'invalid')
  assert.equal((await w.submit('R4', input)).state, 'registration-required')
  await f.change('Program', 'follow-up@1', replacement)
  assert.equal((await w.submit('R4', input)).state, 'registration-required')
  assert.equal(await f.action(), null)
  assert.deepEqual(f.charges(), [])
  await f.change('Program', 'follow-up@1', { artifact })
  assert.equal((await w.submit('R4', input)).state, 'waiting')
  assert.equal((await f.action()).admission, 'registered')
  assert.equal((await w.rpc.run({ artifact, input: { ...input, revision: 2 } }, 'R4')).state, 'conflict')
  assert.equal((await w.rpc.run({ artifact: replacement.artifact, input }, 'R4')).state, 'conflict')
  assert.equal((await w.submit('R5', input)).id, 'A8')
  assert.equal(f.charges().length, 2)
  assert.equal(new Set(f.charges().map((c) => c.attempt)).size, 2)
  await f.change('Grant', 'sales', { read: false })
  assert.equal((await w.rpc.replay('R4')).state, 'denied')
  assert.equal((await w.submit('R4', input)).state, 'denied')
})

test('the owner never refunds an unresolved charge or resets an exhausted budget', async (t) => {
  const f = await fixture(t, { grant: { units: 0 } })
  const w = await f.boot()
  assert.equal((await w.submit('R4', input)).state, 'exhausted')
  assert.deepEqual(f.charges(), [])
  await f.change('Grant', 'sales', { units: 1 })
  const lost = { ...input, note: 'lost reply' }
  assert.equal((await w.submit('R5', lost)).state, 'uncertain')
  await w.stop()
  await f.change('Defaults', 'sales', replacement)
  const next = await f.boot()
  assert.equal((await next.submit('R4', input)).state, 'exhausted')
  assert.equal((await next.submit('R5', lost)).state, 'uncertain')
  assert.equal((await f.action('R5')).remaining.units, 0)
  assert.equal(f.charges().length, 1)
  assert.equal((await next.rpc.replay('R5')).state, 'inconclusive')
  assert.deepEqual(await tasks(f), [])
})

test('uncertainty and refusal choose their own branches, a new request sees the new defaults', async (t) => {
  const f = await fixture(t)
  const w = await f.boot()
  const maybe = { ...input, note: 'maybe next budget cycle' }
  assert.equal((await w.submit('R4', maybe)).state, 'review')
  assert.equal((await w.submit('R5', { ...input, note: 'declined' })).state, 'closed')
  await f.change('Defaults', 'sales', replacement)
  assert.equal((await w.rpc.run({ artifact: null, input: maybe }, 'R6')).state, 'manual')
  assert.equal((await f.action('R6')).model, 'model@2')
  assert.equal((await w.rpc.replay('R4')).state, 'review')
  assert.deepEqual((await f.get('Pending', 'index')).items, [])
  assert.equal(f.charges().length, 3)
  assert.deepEqual(await tasks(f), [])
})

test('a committed task survives immediate worker death and history requires its original reader', async (t) => {
  const f = await fixture(t)
  const w = await f.boot({ fault: 'after-commit' })
  await w.submit('R4', input)
  await assert.rejects(w.advance(due))
  assert.equal(await w.exit, 'SIGKILL')
  const other = await f.boot({ now: due, reader: false })
  assert.equal((await other.rpc.replay('R4')).state, 'missing-reader')
  const next = await f.boot({ now: due })
  assert.equal((await next.submit('R4', input)).state, 'task')
  assert.equal((await next.rpc.replay('R4')).state, 'task')
  assert.equal((await tasks(f)).length, 1)
  assert.equal(f.charges().length, 1)
})

test('an incompatible target cannot dispatch or silently run locally', async () => {
  const target = { capabilities: async () => ({ run: 'program/2' }), run: assert.fail }
  await assert.rejects(bind(target, artifact, assert.fail), /Unsupported durable Program/)
  target.capabilities = async () => ({ run: 'program/1', reader: 'follow-up/1' })
  await assert.rejects(bind(target, artifact, assert.fail), /Unsupported durable Program/)
})

test('a more generous grant after restart cannot reset the original instruction allowance', async (t) => {
  const f = await fixture(t, { grant: { steps: 40 } })
  const first = await f.boot()
  await first.submit('R4', input)
  const before = await f.action()
  await first.advance(hop)
  const waiting = await f.action()
  assert.equal(waiting.state, 'waiting')
  assert.ok(waiting.remaining.steps < before.remaining.steps)
  await first.stop()
  await f.change('Grant', 'sales', { revision: 2, steps: 5000 })
  const next = await f.boot({ now: hop })
  assert.equal((await next.advance(due)).reads, 0)
  const a = await f.action()
  assert.equal(a.state, 'exhausted')
  assert.equal(a.remaining.steps, 0)
  assert.equal(f.charges().length, 1)
  assert.deepEqual(await tasks(f), [])
})

test('a closure between the fresh read and commit forces a new decision at the owning writer', async (t) => {
  const { actions } = await import('./actions.mjs')
  const { scheduler, virtualClock } = await import('./scheduler.mjs')
  const f = await fixture(t)
  const first = await f.boot()
  await first.submit('R4', input)
  await first.stop()

  let reads = 0
  const store = f.observe(async (url, init) => {
    const response = await fetch(url, init)
    if (url.pathname === '/v1/get' && JSON.parse(init.body).type === 'Opportunity' && ++reads === 1)
      await f.change('Opportunity', 'O7', { revision: 2, closed: true })
    return response
  })
  const clock = virtualClock(due)
  const { deliver } = actions({ store, clock, judge: assert.fail, afterWait: assert.fail })
  const replacement = scheduler({ store, clock, deliver })
  await replacement.recover()
  await replacement.close()
  assert.equal(reads, 2)
  assert.equal((await f.action()).state, 'suppressed')
  assert.equal((await f.action()).observation.revision, 2)
  assert.deepEqual(await tasks(f), [])
  assert.equal(f.charges().length, 1)
})
