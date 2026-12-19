import assert from 'node:assert/strict'
import test from 'node:test'
import { scheduler, virtualClock } from './scheduler.mjs'

const day = 86_400_000
const start = Date.parse('2026-12-19T09:00:00Z')

function index(items) {
  return {
    items,
    async get(type, id) {
      assert.deepEqual([type, id], ['Pending', 'index'])
      return this.items.length ? structuredClone({ items: this.items }) : null
    },
  }
}

test(
  'recover registers a native timer and delivers without a clock advance',
  { timeout: 3000 },
  async (t) => {
    const at = Date.now() + 40
    const store = index([{ key: 'R4', at }])
    const fired = Promise.withResolvers()
    const worker = scheduler({
      store,
      onError: fired.reject,
      async deliver(item) {
        assert.ok(Date.now() >= at)
        store.items = []
        fired.resolve(item)
      },
    })
    t.after(() => worker.close())
    await worker.recover()
    assert.deepEqual(await fired.promise, { key: 'R4', at })
  }
)

test('a replacement drains overdue work and arms the rest in deadline order', async (t) => {
  const at = start + 365 * day
  const due = start + 394 * day
  const clock = virtualClock(start)
  const store = index([
    { key: 'R5', at: due + 1 },
    { key: 'R4', at },
  ])
  const received = []
  const options = {
    store,
    clock,
    async deliver(item) {
      received.push(item)
      store.items = store.items.filter((entry) => entry.key !== item.key)
      if (item.at === at) store.items.push({ key: item.key, at: due })
    },
  }
  const original = scheduler(options)
  await original.recover()
  await original.close()
  const worker = scheduler(options)
  t.after(() => worker.close())
  await clock.advanceTo(at)
  assert.deepEqual(received, [])
  await Promise.all([worker.recover(), worker.recover(), worker.recover()])
  assert.deepEqual(received, [{ key: 'R4', at }])
  await clock.advanceTo(due - 1)
  assert.equal(received.length, 1)
  await clock.advanceTo(due + 1)
  assert.deepEqual(received.slice(1), [
    { key: 'R4', at: due },
    { key: 'R5', at: due + 1 },
  ])
  assert.deepEqual(store.items, [])
  await assert.rejects(clock.advanceTo(start), RangeError)
})

test('an unconsumed wake stops without spinning and can be recovered later', async (t) => {
  const store = index([{ key: 'R4', at: start }])
  let calls = 0
  const worker = scheduler({
    store,
    clock: virtualClock(start),
    async deliver() {
      if (++calls === 2) store.items = []
    },
  })
  t.after(() => worker.close())
  await assert.rejects(worker.recover(), /did not consume/)
  assert.equal(calls, 1)
  await worker.recover()
  assert.equal(calls, 2)
})
