import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fixture, artifact, input, due, start } from './fixture.mjs'
import { meter } from './meter.mjs'

const minute = 60000
const plan = { artifact, input, computation: { policy: 'reconnect@1', variant: 'control' } }
const rounds = Number(process.env.OWNER_TRIALS ?? 1)
if (!Number.isInteger(rounds) || rounds < 1 || rounds > 10) throw Error('Invalid trial count')

// Measure the same compiled Program on both sides of an executor handoff.
// No observer request between the cold restart and the end of the window.
async function trial(t, ownerWake, size, distinct) {
  const m = meter()
  const f = await fixture(t, {
    meter: m,
    ownerWake,
    delivery: 'pipeline',
    defaults: { computation: 'reconnect@1', freshness: 'edition-1' },
    grant: { allowReuse: true },
  })
  if (distinct)
    await f.observe().transaction(async (tx) => {
      for (let i = 0; i < size; i++)
        tx.put('Opportunity', 'O' + i, {
          id: 'O' + i,
          revision: 1,
          owner: 'Pat',
          closed: false,
          contactAllowed: true,
        })
    })
  const w = await f.boot({ executor: 'workflow' })
  const before = await w.stats()
  const refs = await Promise.all(
    Array.from({ length: size }, (_, i) =>
      w.rpc.run(distinct ? { ...plan, input: { ...input, id: 'O' + i } } : plan, 'R' + i)
    )
  )
  const admission = await w.stats()
  assert.equal(new Set(refs.map((r) => r.id)).size, size)
  assert.ok(refs.every((r) => r.state === 'waiting'))
  assert.equal(admission.batches - before.batches, 1)
  assert.equal(f.charges().length, distinct ? size : 1)
  const idleMark = m.snapshot()
  const idle = await w.advance(start + minute)
  assert.equal(idle.sends, 0)
  const idleWork = m.snapshot(idleMark)
  await w.stop()
  await f.restart()
  const mark = m.snapshot()
  const cold = performance.now()
  const next = await f.boot({ now: due, executor: 'workflow' })
  const begin = performance.now()
  const done = await next.advance(due + minute)
  const end = performance.now()
  const deliveryMs = end - begin,
    coldMs = end - cold
  await next.stop()
  const { owner, registry } = m.snapshot(mark)
  const spans = m.spans(mark)
  assert.equal(done.accepted, size)
  assert.equal(done.lookups, 0)
  assert.equal(done.ownerWakes, Number(ownerWake))
  assert.equal(owner.failures + registry.failures, 0)
  assert.ok(owner.statements > 0 && registry.statements > 0)
  assert.equal(owner.methods.wake ?? 0, Number(ownerWake))
  assert.equal(owner.methods.mutateBatch ?? 0, Number(!ownerWake))
  assert.equal(owner.methods.get ?? 0, ownerWake ? 1 : distinct ? 36 : 6)
  if (ownerWake) assert.ok(registry.methods.verify <= 12)
  const history = await f.history()
  const tasks = history.filter((r) => r.type === 'Task')
  assert.equal(tasks.length, size)
  assert.equal(new Set(tasks.map((r) => r.act)).size, 1)
  assert.equal(f.charges().length, distinct ? size : 1)
  const actions = history.filter((r) => r.type === 'Action' && r.data.state === 'task')
  assert.equal(actions.length, size)
  return {
    ownerWake,
    size,
    distinct,
    admission: admission.ownerCalls - before.ownerCalls,
    idle: {
      gateway: idle.ownerCalls - admission.ownerCalls,
      owner: idleWork.owner.calls,
      registry: idleWork.registry.calls,
    },
    gateway: done.ownerCalls,
    gatewayHeadersMs: Number(done.ownerMs.toFixed(2)),
    windowMs: Number(deliveryMs.toFixed(2)),
    coldMs: Number(coldMs.toFixed(2)),
    methodMs: Object.fromEntries(
      ['wake', 'get', 'getMany', 'mutateBatch', 'alarm'].map((name) => [
        name,
        spans
          .filter((span) => span.kind === 'owner' && span.method === name)
          .reduce((total, span) => total + span.end - span.start, 0),
      ])
    ),
    owner,
    registry,
    outcomes: actions.map((r) => r.data).sort((a, b) => a.key.localeCompare(b.key)),
  }
}

for (const [size, distinct] of [
  [1, false],
  [16, false],
  [16, true],
]) {
  test(
    'compare cold delivery and an idle sweep for ' +
      size +
      (size === 1 ? ' Action with ' : ' Actions with ') +
      (distinct ? 'distinct inputs' : 'one input'),
    async (t) => {
      for (let i = 0; i < rounds; i++) {
        const results = []
        for (const local of i % 2 ? [true, false] : [false, true]) {
          await t.test((local ? 'owner' : 'executor') + ' ' + (i + 1), async (child) => {
            const { outcomes, ...data } = await trial(child, local, size, distinct)
            child.diagnostic(JSON.stringify(data))
            results[Number(local)] = { ...data, outcomes }
          })
        }
        const [external, local] = results
        assert.deepEqual(external.outcomes, local.outcomes)
        assert.equal(external.gateway, distinct ? 38 : 8)
        assert.equal(local.gateway, 2)
        assert.equal(external.admission, 5)
        assert.equal(local.admission, 5)
        assert.ok(local.owner.calls + local.registry.calls < external.owner.calls + external.registry.calls)
      }
    }
  )
}
