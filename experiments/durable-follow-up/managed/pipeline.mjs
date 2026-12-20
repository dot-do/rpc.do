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

// Production-shaped send port. The producer and the consumer both use
// Pending, which stays durable through send failure or missing output.
export function batchDelivery({ store, clock, deliver, bucket, stream, stats }) {
  async function due(through) {
    const pending = await store.get('Pending', 'index')
    return (pending?.items ?? []).filter((item) => item.at <= through)
  }

  async function consume(key, through) {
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
      for (const item of await due(through)) await deliver(item)
    }
    // Crash before this acknowledgment leaves the entire file replayable.
    await bucket.delete(key)
    stats.rolls++
  }

  async function sweep() {
    const now = clock.now()
    const active = await bucket.get(marker)
    if (active) {
      const { through } = await active.json()
      if (!Number.isSafeInteger(through) || through > now) throw Error('Invalid dispatch window')
      if (now < through + minute) return
      const files = await bucket.list({ prefix, limit: 16 })
      for (const { key } of files.objects) await consume(key, through)
      const remaining = await due(through)
      if (remaining.length && now < through + 5 * minute) return
      // The owner can recover without the stream, even if the send succeeded
      // and its output never arrived. Avoid an unbounded republish loop.
      for (const item of remaining) {
        stats.fallbacks++
        await deliver(item)
      }
      await bucket.delete(marker)
    }
    if (!(await due(now)).length) return
    // One in-flight window per fixture. A production fleet must elect or
    // fence sweepers. A marker is a repair hint, never a completion receipt.
    await bucket.put(marker, JSON.stringify({ through: now }))
    await stream.send([notice(now)])
    stats.sends++
  }
  return sweep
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
  const bucket = await storage.getR2Bucket('BATCH')
  const stream = {
    async send(batch) {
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
  const unsubscribe = clock.subscribe(sweep)
  return {
    recover: sweep,
    close() {
      unsubscribe()
      return storage.dispose()
    },
  }
}
