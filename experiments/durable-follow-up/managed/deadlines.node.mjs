import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { artifact, start, due, day, hop, fixture, input } from './fixture.mjs'
import { meter } from './meter.mjs'

const minute = 60_000
const setup = (t, options) =>
  fixture(t, {
    delivery: 'pipeline',
    ownerWake: true,
    deadlines: true,
    defaults: { reuse: 'review@1', computation: 'reconnect@1', freshness: 'edition-1' },
    grant: { allowReuse: true },
    ...options,
  })

const plan = { artifact, input, computation: { policy: 'reconnect@1', variant: 'control' } }
const batch = (w, n) => Promise.all(Array.from({ length: n }, (_, i) => w.rpc.run(plan, 'R' + i)))
const tasks = async (f) => (await f.history()).filter((row) => row.type === 'Task')

test('one alarm checkpoint covers sixteen Actions and reopens both deadlines', async (t) => {
  const f = await setup(t)
  const w = await f.boot()
  await batch(w, 16)
  const initial = await w.stats()
  assert.deepEqual([initial.next, initial.timerWrites, initial.alarmSettings], [hop, 1, 1])
  await w.stop()
  await f.restart()
  const next = await f.boot({ now: hop - 1 })
  const reopened = await next.stats()
  assert.deepEqual([reopened.reopened, reopened.next, reopened.armed], [1, hop, true])
  assert.deepEqual(
    [reopened.ownerCalls, reopened.r2.get, reopened.timerSyncs, reopened.timerWrites],
    [1, 1, 1, 0]
  )
  const sent = await next.advance(hop)
  assert.deepEqual([sent.alarms, sent.next, sent.sends], [1, hop + minute, 1])
  const rolled = await next.advance(hop + minute)
  assert.deepEqual([rolled.alarms, rolled.next, rolled.accepted], [2, due, 16])
  await next.stop()
  await f.restart()
  const last = await f.boot({ now: due - 1 })
  assert.equal((await last.stats()).reopened, 1)
  await last.advance(due)
  const end = await last.advance(due + minute)
  assert.deepEqual([end.alarms, end.next, end.accepted], [2, null, 16])
  assert.equal(f.charges().length, 1)
  assert.equal((await tasks(f)).length, 16)
})

test('indexed rollback drains an in-flight window and a later re-enable retires the stale alarm', async (t) => {
  const f = await setup(t)
  const w = await f.boot()
  await w.submit('R4', input)
  await w.advance(due)
  await w.stop()
  await f.restart()
  const old = await f.boot({ now: due + minute, deadlines: false })
  assert.equal((await old.stats()).accepted, 1)
  await old.stop()
  await f.restart()
  const restored = await f.boot({ now: due + 2 * minute })
  const current = await restored.stats()
  assert.deepEqual(
    [current.reopened, current.armed, current.next, current.alarmCancellations],
    [1, false, null, 1]
  )
  assert.deepEqual(await restored.advance(due + day), current)
  assert.equal((await tasks(f)).length, 1)
  assert.equal(f.charges().length, 1)
})

test('startup reconstructs a missing registration after a hard stop before arming', async (t) => {
  const f = await setup(t)
  const w = await f.boot({ fault: 'before-registration' })
  await assert.rejects(w.submit('R4', input))
  assert.equal(await w.exit, 'SIGKILL')
  assert.equal((await f.action()).wait.at, hop)
  await f.restart()
  const next = await f.boot({ now: start + 10 * day, fault: 'duplicate-roll' })
  const restored = await next.stats()
  assert.deepEqual([restored.reopened, restored.next, restored.timerWrites], [0, hop, 1])
  await next.advance(due)
  const final = await next.advance(due + minute)
  assert.deepEqual([final.alarms, final.rolls, final.accepted, final.armed], [2, 2, 1, false])
  assert.equal((await tasks(f)).length, 1)
  assert.equal(f.charges().length, 1)
})

test('a new start preempts a long wait and a second arrival joins its in-flight window', async (t) => {
  const f = await setup(t)
  const w = await f.boot({ fault: 'lost-alarm' })
  await w.submit('R4', input)
  const initial = await w.stats()
  assert.deepEqual([initial.next, initial.repairs, initial.armed], [hop, 1, true])
  const { key } = await w.rpc.findOrCreate({ artifact, input })
  const first = await w.stats()
  assert.deepEqual([first.sends, first.alarms, first.next], [1, 1, start + minute])
  const second = await w.rpc.findOrCreate({ artifact, input: { ...input, revision: 2 } })
  assert.notEqual(second.key, key)
  assert.equal((await w.stats()).timerWrites, first.timerWrites)
  const started = await w.advance(start + minute)
  assert.deepEqual([started.accepted, started.next, started.alarms], [2, hop, 2])
  assert.equal(f.charges().length, 3)
  await w.advance(due)
  const done = await w.advance(due + minute)
  assert.deepEqual([done.alarms, done.next, done.accepted], [4, null, 5])
  assert.equal((await tasks(f)).length, 3)
  assert.equal(f.charges().length, 3)
})

for (const fault of ['drop-roll', 'bad-roll', 'reject-send']) {
  test(fault + ' keeps the durable five-minute fallback and rechecks authorization', async (t) => {
    const f = await setup(t)
    const w = await f.boot({ fault })
    await w.submit('R4', input)
    const marker = await w.advance(due)
    assert.equal(marker.sendFailures, Number(fault === 'reject-send'))
    const missing = await w.advance(due + minute)
    assert.deepEqual([missing.rejected, missing.next], [Number(fault === 'bad-roll'), due + 5 * minute])
    assert.deepEqual(await w.advance(due + 5 * minute - 1), missing)
    await f.change('Grant', 'sales', { execute: false, revision: 2 })
    const repaired = await w.advance(due + 5 * minute)
    assert.deepEqual([repaired.fallbacks, repaired.accepted, repaired.armed], [1, 1, false])
    assert.equal((await f.action()).state, 'denied')
    assert.equal((await tasks(f)).length, 0)
  })
}

for (const fault of ['silent-alarm-loss', 'unavailable-once']) {
  test(fault + ' repairs once through the scheduled wake', async (t) => {
    const f = await setup(t)
    const w = await f.boot({ fault })
    await w.submit('R4', input)
    await w.advance(due)
    const done = await w.advance(due + minute)
    assert.deepEqual([done.repairs, done.alarms, done.accepted, done.armed], [1, 2, 1, false])
    assert.equal(done.ownerWakes, fault === 'unavailable-once' ? 2 : 1)
    assert.equal((await tasks(f)).length, 1)
    assert.equal(f.charges().length, 1)
  })
}

test('a replacement retires an unacknowledged window after a lost owner reply', async (t) => {
  const f = await setup(t)
  const w = await f.boot({ fault: 'after-commit' })
  await w.submit('R4', input)
  await w.advance(due)
  await assert.rejects(w.advance(due + minute))
  assert.equal(await w.exit, 'SIGKILL')
  const before = await f.history()
  assert.equal(before.filter((row) => row.type === 'Task').length, 1)
  await f.restart()
  const next = await f.boot({ now: due + minute })
  const result = await next.stats()
  assert.deepEqual([result.ownerWakes, result.accepted, result.rolls, result.armed], [1, 0, 1, false])
  assert.deepEqual(await next.advance(due + day), result)
  assert.equal((await next.rpc.replay('R4')).state, 'task')
  assert.deepEqual(await f.history(), before)
  assert.equal(f.charges().length, 1)
})

test('a lost provider reply leaves only one recovery signal and never repays', async (t) => {
  const f = await setup(t)
  const w = await f.boot({ fault: 'after-charge' })
  await assert.rejects(batch(w, 3))
  assert.equal(await w.exit, 'SIGKILL')
  await f.restart()
  const next = await f.boot({ now: start + minute - 1 })
  assert.equal((await next.stats()).next, start + minute)
  await next.advance(start + minute)
  const settled = await next.advance(start + 2 * minute)
  assert.deepEqual([settled.lookups, settled.next], [1, hop + 2 * minute])
  await next.advance(due)
  await next.advance(due + minute)
  assert.equal((await tasks(f)).length, 3)
  assert.equal(f.charges().length, 1)
})

test('one full group leaves the next deadline armed for a later authorization check', async (t) => {
  const f = await setup(t)
  const w = await f.boot()
  await batch(w, 17)
  await w.advance(due)
  const first = await w.advance(due + minute)
  assert.deepEqual([first.next, first.accepted, first.sends], [due + 2 * minute, 16, 2])
  const [remaining] = (await f.get('Pending', 'index')).items
  await f.change('Grant', 'sales', { allowReuse: false, revision: 2 })
  const last = await w.advance(due + 2 * minute)
  assert.deepEqual([last.next, last.accepted, last.ownerWakes], [null, 17, 2])
  assert.equal((await f.action(remaining.key)).state, 'denied')
  assert.equal((await tasks(f)).length, 16)
  assert.equal(f.charges().length, 1)
})

// Let the existing v4 journal alarm finish after each burst. Observing
// workerd's meter costs no owner traffic and keeps the time windows equal.
async function waitJournal(m) {
  const limit = Date.now() + 10000
  while (Date.now() < limit) {
    const last = m
      .spans()
      .findLast((e) => e.kind === 'owner' && ['alarm', 'mutateBatch', 'wake'].includes(e.method))
    if (last?.method === 'alarm') return
    await delay(20)
  }
  throw Error('No journal alarm observed')
}

async function trial(t, deadlines) {
  const m = meter()
  const f = await setup(t, { deadlines, meter: m, audit: true })
  await waitJournal(m)
  const mark = m.snapshot()
  const w = await f.boot()
  const cold = await w.stats()
  await batch(w, 16)
  const admission = await w.stats()
  await waitJournal(m)
  const idle = { ticks: 0, gateway: 0, gets: 0, timer: 0 }
  let status = admission
  for (let at = start + day; at <= due; at += day) {
    const prev = status
    status = await w.advance(at)
    if (at === hop || at === due) {
      status = await w.advance(at + minute)
      await waitJournal(m)
      continue
    }
    idle.ticks++
    idle.gateway += status.ownerCalls - prev.ownerCalls
    idle.gets += status.r2.get - prev.r2.get
    if (deadlines) {
      idle.timer +=
        status.timerControls -
        prev.timerControls +
        status.timerSyncs -
        prev.timerSyncs +
        status.alarms -
        prev.alarms
      assert.deepEqual(status, prev)
    }
  }
  await w.stop()
  const { owner, registry } = m.snapshot(mark)
  const { delivered, committed } = await f.audit().status()
  assert.deepEqual(delivered, committed)
  assert.ok(owner.methods.alarm >= 3)
  assert.equal(owner.failures + registry.failures, 0)
  assert.deepEqual([status.accepted, status.sends, status.ownerWakes], [32, 2, 2])
  assert.deepEqual(
    [idle.ticks, idle.gateway, idle.gets, idle.timer],
    [392, deadlines ? 0 : 392, deadlines ? 0 : 392, 0]
  )
  assert.equal(cold.ownerCalls, 1)
  assert.equal(admission.ownerCalls - cold.ownerCalls, 5)
  assert.equal(f.charges().length, 1)
  const history = await f.history()
  assert.equal(history.filter((r) => r.type === 'Task').length, 16)
  const outcomes = history
    .filter((r) => r.type === 'Action' && r.data.state === 'task')
    .map((r) => r.data)
    .sort((a, b) => a.key.localeCompare(b.key))
  assert.equal(outcomes.length, 16)
  const {
    timerSyncs,
    timerControls,
    timerWrites,
    timerReads,
    alarmSettings,
    alarmCancellations,
    alarms,
    timerAlarmMs,
    timerSyncMs,
  } = status
  if (deadlines) assert.deepEqual([timerSyncs, timerWrites, alarmSettings, alarms], [6, 5, 4, 4])
  const timer = {
    timerSyncs,
    timerControls,
    timerReads,
    timerWrites,
    alarmSettings,
    alarmCancellations,
    alarms,
    timerAlarmMs,
    timerSyncMs,
  }
  t.diagnostic(
    JSON.stringify({ deadlines, idle, gateway: status.ownerCalls, r2: status.r2, timer, owner, registry })
  )
  return { outcomes, owner, registry }
}

const rounds = Number(process.env.DEADLINE_TRIALS ?? 1)
if (!Number.isInteger(rounds) || rounds < 1 || rounds > 10) throw Error('Invalid trial count')
test('compare 394 daily checks plus two file windows with the same 16 Actions', async (t) => {
  for (let round = 0; round < rounds; round++) {
    const results = []
    for (const deadlines of round % 2 ? [true, false] : [false, true]) {
      await t.test((deadlines ? 'deadline' : 'indexed') + ' ' + (round + 1), async (child) => {
        results[Number(deadlines)] = await trial(child, deadlines)
      })
    }
    const [indexed, armed] = results
    assert.deepEqual(armed.outcomes, indexed.outcomes)
    assert.equal(indexed.owner.methods.get - armed.owner.methods.get, 392)
    assert.equal(indexed.registry.methods.resolve - armed.registry.methods.resolve, 392)
    assert.equal(
      indexed.registry.methods.verify -
        2 * indexed.owner.methods.alarm -
        (armed.registry.methods.verify - 2 * armed.owner.methods.alarm),
      392
    )
  }
})
