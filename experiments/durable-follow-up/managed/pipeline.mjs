// Low urgency dispatch for one private owner. The only data on the stream
// is a version and an upper time bound. A file cannot supply a plan, key,
// credentials, eligibility decision or a new budget.
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const runtime = createRequire(resolve(process.env.DOTDO_RUNTIME, 'package.json'))
const { Miniflare } = runtime('miniflare')
const { readRoll } = await import(pathToFileURL(resolve(process.env.DOTDO_RUNTIME, 'src/roll.ts')).href)
const minute = 60_000
const marker = 'control/in-flight'
const prefix = 'execution/'
const notice = (through) => ({ payload: JSON.stringify({ v: 1, through }) })

export function earliest(items) {
  let at = Infinity
  for (const item of items) {
    if (!Number.isSafeInteger(item.at)) throw Error('Invalid wake deadline')
    at = Math.min(at, item.at)
  }
  return at === Infinity ? undefined : { at }
}

// The owner retains pending work through send failures or missing output.
// Indexed delivery reads it here. A signaled owner decides when to claim.
export function batchDelivery({
  store,
  clock,
  deliver,
  deliverGroup,
  drain,
  wakeOwner,
  isOwnerWait,
  bucket,
  stream,
  stats,
  deadlines = false,
}) {
  if (drain && (store || deliver || wakeOwner)) throw Error('Use one delivery mode per private inbox')

  if (deadlines && !wakeOwner) throw Error('Deadline delivery requires a private owner wake')

  const window = (through) => ({ at: through + minute, window: true })
  async function send(through) {
    try {
      await stream.send([notice(through)])
      stats.sends++
    } catch (error) {
      if (!deadlines) throw error
      // The durable marker already covers a rejected or ambiguous send.
      stats.sendFailures++
    }
  }

  // A known owner already has a durable retry alarm. Its private nudge
  // coalesces behind the same marker used for indexed delivery. It supplies
  // no identities or authority. A failed send leaves the fallback armed.
  const reserve = (through) =>
    bucket.put(marker, JSON.stringify({ through }), {
      onlyIf: { etagDoesNotMatch: '*' },
    })
  async function notify() {
    const through = clock.now()
    if (!Number.isSafeInteger(through)) throw Error('Invalid dispatch window')
    if (!(await reserve(through))) return
    await send(through)
    if (deadlines) return window(through)
  }

  async function due(through) {
    const pending = await store.get('Pending', 'index')
    return (pending?.items ?? []).filter((item) => item.at <= through)
  }

  async function dispatch(items) {
    for (let i = 0; i < items.length; ) {
      if (!deliverGroup || !items[i].computation) {
        await deliver(items[i++])
        continue
      }
      const begin = i
      while (items[i]?.computation && i - begin < 16) i++
      await deliverGroup(items.slice(begin, i))
    }
  }

  async function consume(key, through, wake) {
    const file = await bucket.get(key)
    if (!file) return
    let rows
    try {
      const { text } = await readRoll(file.body, key.endsWith('.gz'), 65536, file.size)
      rows = text
        .trimEnd()
        .split('\n')
        .flatMap((line) => JSON.parse(line))
    } catch {
      // Reject unreadable output without blocking recovery from the owner.
      // The dedicated inbox only contains replaceable time hints.
      stats.rejected++
      await bucket.delete(key)
      return
    }
    // Compare against the trusted intent before looking up any work.
    if (rows.some((row) => row?.payload === notice(through).payload)) {
      if (wake) await wake()
      else await dispatch(await due(through))
    }
    // Crash before this acknowledgment leaves the entire file replayable.
    await bucket.delete(key)
    stats.rolls++
  }

  async function sweep(armed = false) {
    const now = clock.now()
    if (deadlines && armed) {
      // A due, committed hint can reserve the window directly. A stale hint
      // costs a wake but only the owner can decide or create a task.
      const reserved = await notify()
      if (reserved) return reserved
    }
    const active = await bucket.get(marker)
    if (active) {
      const { through } = await active.json()
      if (!Number.isSafeInteger(through) || through > now) throw Error('Invalid dispatch window')
      if (now < through + minute) return window(through)
      const files = await bucket.list({ prefix, limit: 16 })
      if (drain) {
        let delivered = false
        const wake = async () => {
          if (delivered) return
          // A later arrival can reserve its own window during this drain.
          // Never delete that newer intent when the older call finishes.
          // The owner's alarm covers a hard stop after removing the marker.
          await bucket.delete(marker)
          try {
            await drain()
            delivered = true
          } catch (error) {
            await reserve(through)
            throw error
          }
        }
        for (const { key } of files.objects) await consume(key, through, wake)
        if (!delivered && now >= through + 5 * minute) {
          stats.fallbacks++
          await wake()
        }
        return
      }
      if (wakeOwner) {
        // One bounded decision per accepted window, including duplicate files.
        // The roll only unlocks delivery. The private clock supplies "now".
        let delivered = false,
          more = false
        const wake = async () => {
          if (delivered) return
          const result = await wakeOwner(now)
          more = result.more
          if (!result.accepted && more) {
            // Only the executor can start an Action or consult the provider.
            // Never reinterpret a failed local decision as a new paid attempt.
            const external = []
            for (const item of await due(now)) {
              if (external.length === 16 || isOwnerWait(item)) break
              external.push(item)
            }
            await dispatch(external)
            more = (await due(now)).length > 0
          }
          delivered = true
        }
        for (const { key } of files.objects) await consume(key, through, wake)
        if (!delivered && now >= through + 5 * minute) {
          stats.fallbacks++
          await wake()
        }
        if (!delivered) return { at: through + 5 * minute, window: true }
        await bucket.delete(marker)
        if (more) return notify()
        // The owner may have consumed a 365-day hop and scheduled the rest.
        if (deadlines) return earliest((await store.get('Pending', 'index'))?.items ?? [])
        return
      }
      for (const { key } of files.objects) await consume(key, through)
      const remaining = await due(through)
      if (remaining.length && now < through + 5 * minute) return
      // The owner can recover without the stream, even if the send succeeded
      // and its output never arrived. Avoid an unbounded republish loop.
      stats.fallbacks += remaining.length
      await dispatch(remaining)
      await bucket.delete(marker)
    }
    if (drain) return
    if (deadlines) {
      const next = earliest((await store.get('Pending', 'index'))?.items ?? [])
      if (!next || next.at > now) return next
    } else if (!(await due(now)).length) return
    // One in-flight window per fixture. A production fleet must elect or
    // fence sweepers. A marker is a repair hint, never a completion receipt.
    await bucket.put(marker, JSON.stringify({ through: now }))
    await send(now)
    return window(now)
  }
  if (!drain) return sweep
  let active
  function recover() {
    active ??= sweep().finally(() => {
      active = undefined
    })
    return active
  }
  return Object.assign(recover, { notify })
}

// Miniflare's Pipeline send() is a no-op. Model one-minute file availability
// explicitly, using persistent local R2 for the files and v4 for roll decoding.
// The fixture clock drives a periodic sweep instead of one timer per Action.
export async function pipelineScheduler(options) {
  const { dir, clock, fault, stats } = options
  Object.assign(stats, { sends: 0, rolls: 0, fallbacks: 0, rejected: 0 })
  const storage = new Miniflare({
    script: 'export default {fetch(){return new Response(null,{status:404})}}',
    modules: true,
    host: '127.0.0.1',
    port: 0,
    cf: false,
    compatibilityDate: '2026-07-14',
    r2Buckets: ['BATCH'],
    r2Persist: dir,
  })
  const raw = await storage.getR2Bucket('BATCH')
  stats.r2 = { get: 0, put: 0, list: 0, delete: 0 }
  stats.sendFailures = 0
  const bucket = Object.fromEntries(
    Object.keys(stats.r2).map((op) => [
      op,
      (...args) => {
        stats.r2[op]++
        return raw[op](...args)
      },
    ])
  )
  const stream = {
    async send(batch) {
      if (fault === 'reject-send') throw Error('stream unavailable')
      if (fault === 'drop-roll') return
      if (fault === 'bad-roll') {
        await bucket.put(prefix + crypto.randomUUID() + '.ndjson', '{')
        return
      }
      const copies = fault === 'duplicate-roll' ? 2 : 1
      for (let i = 0; i < copies; i++)
        await bucket.put(prefix + crypto.randomUUID() + '.ndjson', JSON.stringify(batch) + '\n')
    },
  }
  const sweep = batchDelivery({ ...options, bucket, stream })
  if (options.deadlines) {
    const { deadlineScheduler } = await import('./deadline.mjs')
    const timer = await deadlineScheduler(options, sweep)
    return {
      ...timer,
      async close() {
        await timer.close()
        await storage.dispose()
      },
    }
  }
  const unsubscribe = clock.subscribe(sweep)
  return {
    recover: sweep,
    ...(sweep.notify && { notify: sweep.notify }),
    close() {
      unsubscribe()
      return storage.dispose()
    },
  }
}
