import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { artifact, day, due, fixture, hop, input, start } from './fixture.mjs'
import { program } from './program.mjs'

const verifier = resolve(process.env.PRIMITIVES, 'packages/digital-specs/src/verify.mjs')
const { verify } = await import(pathToFileURL(verifier).href)

// Fix the contract independently of either executor, including the bytes
// compiled at 3e1ffb9. One executor agreeing with the other is insufficient.
const pin = 'ffe5e35afae875265f8ade8d7f119962848d74544e00083f4ef0e59e4b7fe868'
assert.equal(createHash('sha256').update(artifact).digest('hex'), pin)
assert.equal(due - start, 394 * day)
const attempt = 'North/A7/ai.reconnectRequest#1/1'
const receipt = 'reconnect/O7/R4'
const wake = (at) => ({ key: 'R4', at, wake: 'North/A7/until#1/1/' + at })
const replacement = { artifact: program('follow-up@2'), model: 'model@2' }
const executors = ['local', 'workflow']

async function boot(f, executor, options) {
  const worker = await f.boot({ executor, ...options })
  assert.equal((await worker.rpc.capabilities()).executor, executor)
  return worker
}

function observe(rows, charges, state, opportunity) {
  const actions = rows.filter((row) => row.type === 'Action')
  const tasks = rows.filter((row) => row.type === 'Task')
  const last = actions.at(-1)
  const a = last.data
  const eligible = state === 'task'
  // Count only the Program work. Claim visits 5 nodes, each wait visits 16.
  const ticks = { task: 27, suppressed: 23, denied: 0, exhausted: 27 }
  const remaining = { reserved: 195, waiting: 179, [state]: 163 - ticks[state] }
  for (const row of actions) {
    assert.ok(row.act)
    assert.equal(row.id, 'R4')
    assert.equal(row.data.id, 'A7')
    assert.equal(row.data.key, 'R4')
    assert.equal(row.data.model, 'model@1')
    assert.equal(row.data.admission, 'private')
    assert.equal(row.data.pin, pin)
    assert.equal(row.data.artifact, artifact)
    assert.deepEqual(row.data.input, input)
    assert.equal(row.data.attempt, attempt)
    assert.equal(row.data.remaining.units, 0)
    assert.equal(row.data.remaining.deadline, start + 400 * day)
    assert.equal(row.data.remaining.steps, row.data.wait?.at === due ? 163 : remaining[row.data.state])
    if (row.data.state !== 'reserved') assert.deepEqual(row.data.judgment, a.judgment)
  }
  // The owner assigns a single act nonce to each atomic batch. It varies
  // between runs but must link the obligation and receipt to the decision.
  const pending = rows.filter((row) => row.type === 'Pending')
  for (const row of actions.filter((row) => row.data.wait)) {
    assert.deepEqual(pending.find((p) => p.act === row.act)?.data.items, [row.data.wait])
  }
  assert.equal(pending.at(-1).act, last.act)
  assert.deepEqual(pending.at(-1).data.items, [])
  assert.equal(a.wait, undefined)
  for (const row of tasks) {
    assert.equal(row.id, receipt)
    assert.equal(row.act, last.act)
  }
  const id = 'North/R4'
  const expected = {
    state,
    rev: 'follow-up@1',
    grant: 2,
    observation: state === 'denied' ? null : opportunity,
    charges: [{ attempt, model: 'model@1', cost: 1, note: input.note }],
    wakes: [hop, due].map((at) => ({ ...wake(at), accepted: at })),
    effect: eligible ? 'North/A7/tasks.findOrCreate#1/1' : null,
    receipts: eligible ? [receipt] : [],
    writes: eligible
      ? [{ id: receipt, action: 'A7', opportunity: 'O7', evidence: input.note, assignee: 'Jo' }]
      : [],
    allowance: eligible ? 0 : 1,
  }
  const actual = {
    state: a.state,
    rev: a.rev,
    grant: a.grantRevision,
    observation: a.observation ?? null,
    charges,
    wakes: a.wakes,
    effect: a.effect ?? null,
    receipts: actions.filter((row) => row.data.receipt).map((row) => row.data.receipt),
    writes: tasks.map((row) => row.data),
    allowance: a.remaining.tasks,
  }
  const result = verify({ claims: [{ id, expected }], observations: [{ id, actual }] })
  assert.equal(result.status, 'pass', JSON.stringify(result.checks))
}

async function handoff(t, from, to, state) {
  const f = await fixture(t)
  const first = await boot(f, from, { fault: 'before-registration' })
  await assert.rejects(first.submit('R4', input))
  assert.equal(await first.exit, 'SIGKILL')
  const saved = await f.action()
  assert.equal(saved.state, 'waiting')
  assert.equal(saved.due, due)
  assert.deepEqual(saved.wait, wake(hop))
  assert.deepEqual(saved.judgment, {
    attempt,
    model: 'model@1',
    cost: 1,
    confidence: 0.93,
    evidence: input.note,
    decision: 'dated',
    day: '2028-01-17',
  })
  assert.equal(saved.judgedAt, start)
  assert.deepEqual(f.charges(), [{ attempt, model: 'model@1', cost: 1, note: input.note }])
  await f.restart()
  await f.change('Defaults', 'sales', { ...replacement, mode: 'registered' })
  const primary = await boot(f, to)
  assert.equal((await primary.advance(hop - 1)).deliveries, 0)
  // Recover the pending timer without even a retry supplying the key.
  assert.equal((await primary.advance(hop)).accepted, 1)
  assert.deepEqual((await f.action()).wait, wake(due))
  for (const request of [f.pending('R4'), { artifact: null, input }]) {
    const ref = await primary.rpc.run(request, 'R4')
    assert.deepEqual([ref.id, ref.rev, ref.state], ['A7', 'follow-up@1', 'waiting'])
  }
  const opportunity = {
    id: 'O7',
    revision: 2,
    owner: 'Jo',
    contactAllowed: true,
    closed: state === 'suppressed',
  }
  await f.change('Opportunity', 'O7', opportunity)
  await f.change('Grant', 'sales', {
    revision: 2,
    execute: state !== 'denied',
    tasks: state === 'exhausted' ? 0 : 1,
  })
  const other = await boot(f, to === 'local' ? 'workflow' : 'local', { now: hop })
  assert.equal((await primary.advance(due - 1)).reads, 0)
  assert.equal(
    (await f.history()).some((row) => row.type === 'Task'),
    false
  )

  // Deliver the second armed timer *after* the first commit. The harness
  // advances time only. Neither scheduler receives a wake key from the test.
  const winner = await primary.advance(due)
  assert.deepEqual([winner.deliveries, winner.accepted, winner.reads], [2, 2, state === 'denied' ? 0 : 1])
  const history = await f.history()
  const charges = f.charges()
  const duplicate = await other.advance(due)
  assert.deepEqual([duplicate.deliveries, duplicate.accepted, duplicate.reads], [1, 0, 0])
  const a = await f.action()
  assert.deepEqual(a.judgment, saved.judgment)
  observe(history, charges, state, opportunity)
  for (const [worker, stats] of [
    [primary, winner],
    [other, duplicate],
  ]) {
    const replay = await worker.rpc.replay('R4')
    assert.deepEqual(replay, {
      id: 'A7',
      rev: 'follow-up@1',
      state: ['denied', 'exhausted'].includes(state) ? 'inconclusive' : state,
    })
    assert.equal((await worker.advance(due)).reads, stats.reads)
  }
  assert.deepEqual(await f.history(), history)
  assert.deepEqual(f.charges(), charges)
}

for (const from of executors) {
  for (const to of executors) {
    for (const state of ['task', 'suppressed', 'denied', 'exhausted']) {
      test(from + ' → ' + to + ' after worker loss, outcome ' + state, (t) => handoff(t, from, to, state))
    }
  }
}

test('the workflow executor takes different uncertainty branches from the two serialized Programs', async (t) => {
  const f = await fixture(t)
  const w = await boot(f, 'workflow')
  const maybe = { ...input, note: 'maybe next budget cycle' }
  assert.equal((await w.submit('R4', maybe)).state, 'review')
  // Keep the same provider and default. Only the submitted decision arm changes.
  assert.equal((await w.rpc.run({ artifact: replacement.artifact, input: maybe }, 'R5')).state, 'manual')
  assert.deepEqual(
    f.charges().map((charge) => charge.model),
    ['model@1', 'model@1']
  )
  assert.equal((await f.action('R5')).artifact, replacement.artifact)
  assert.deepEqual((await f.get('Pending', 'index')).items, [])
  assert.equal(
    (await f.history()).some((row) => row.type === 'Task'),
    false
  )
})
