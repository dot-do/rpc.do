import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { pipelineScheduler } from './pipeline.mjs'
import { virtualClock } from './scheduler.mjs'

const start = Date.parse('2026-12-19T09:00:00Z')
const minute = 60_000
const timeout = 15_000

async function owner(t, { fault, onDrain } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'known-owner-'))
  const clock = virtualClock(start)
  const calls = []
  const stats = {}
  let scheduler
  t.after(async () => {
    try {
      await scheduler?.close()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
  async function restart() {
    await scheduler?.close()
    scheduler = await pipelineScheduler({
      dir,
      clock,
      stats,
      fault,
      async drain(...args) {
        assert.deepEqual(args, []) // No key, deadline or other authority from the notice.
        calls.push(clock.now())
        await onDrain?.(calls.length, scheduler)
      },
    })
  }
  await restart()
  return {
    calls,
    stats,
    restart,
    notify: () => scheduler.notify(),
    recover: () => scheduler.recover(),
    advance: (ms) => clock.advanceTo(start + ms),
  }
}

test('idle sweeps do no work and a burst survives restart as one drain', { timeout }, async (t) => {
  const f = await owner(t, { fault: 'duplicate-roll' })
  await f.recover()
  assert.deepEqual([f.stats.sends, f.calls.length], [0, 0])
  await Promise.all(Array.from({ length: 32 }, f.notify))
  assert.deepEqual([f.stats.sends, f.calls.length], [1, 0])
  await f.restart()
  await f.advance(minute - 1)
  assert.deepEqual(f.calls, [])
  await f.advance(minute)
  await f.recover()
  await f.advance(10 * minute)
  assert.deepEqual(f.calls, [start + minute])
  assert.deepEqual([f.stats.sends, f.stats.fallbacks], [0, 0])
})

test('a rejected send preserves the marker for cold fallback', { timeout }, async (t) => {
  const f = await owner(t, { fault: 'reject-send' })
  await assert.rejects(f.notify(), /stream unavailable/)
  await f.restart()
  await f.notify() // Coalesced behind the first reservation.
  await f.advance(5 * minute)
  await f.advance(10 * minute)
  assert.deepEqual(f.calls, [start + 5 * minute])
  assert.equal(f.stats.fallbacks, 1)
})

for (const fault of ['drop-roll', 'bad-roll']) {
  test(fault + ' repairs once at five minutes', { timeout }, async (t) => {
    const f = await owner(t, { fault })
    await f.notify()
    await f.advance(minute)
    assert.equal(f.stats.rejected, fault === 'bad-roll' ? 1 : 0)
    await f.advance(5 * minute - 1)
    assert.deepEqual(f.calls, [])
    await f.advance(5 * minute)
    await f.advance(10 * minute)
    assert.deepEqual(f.calls, [start + 5 * minute])
    assert.deepEqual([f.stats.sends, f.stats.fallbacks], [1, 1])
  })
}

test('a signal during a drain survives acknowledgement of the prior window', { timeout }, async (t) => {
  let later
  const f = await owner(t, {
    onDrain(count, scheduler) {
      // Allow a serialized scheduler to finish this drain before recording the next one.
      if (count === 1) later = scheduler.notify()
    },
  })
  await f.notify()
  await f.advance(minute)
  await later
  await f.advance(2 * minute - 1)
  assert.deepEqual(f.calls, [start + minute])
  await f.advance(2 * minute)
  assert.deepEqual(f.calls, [start + minute, start + 2 * minute])
  assert.equal(f.stats.sends, 2)
})

test('a failed drain leaves the notice available to the next sweep', { timeout }, async (t) => {
  const f = await owner(t, {
    onDrain(count) {
      if (count === 1) throw Error('owner unavailable')
    },
  })
  await f.notify()
  await assert.rejects(f.advance(minute), /owner unavailable/)
  await f.recover()
  await f.advance(5 * minute)
  assert.deepEqual(f.calls, [start + minute, start + minute])
  assert.deepEqual([f.stats.sends, f.stats.fallbacks], [1, 0])
})
