import { resolve } from 'node:path'
import { earliest } from './pipeline.mjs'
import { workflowScheduler } from './workflow.mjs'

// One supervised writer and sweeper for this private inbox. The disposable
// alarm pointer grants no authority. Startup always checks R2 and the owner.
export async function deadlineScheduler({ dir, clock, fault, stats }, sweep) {
  let next, candidate, pending
  let revision = 0n
  let uncertain = false
  let dirty = false
  let tail = Promise.resolve()
  const enqueue = (fn) => {
    const job = tail.then(fn)
    tail = job.catch(() => {})
    return job
  }

  // Only the test driver waits for all work unlocked by a clock movement.
  // The timer DO returns immediately after notifying this executor.
  async function run(fn) {
    await enqueue(fn)
    while (pending) {
      const job = pending
      try {
        await job
      } finally {
        if (pending === job) pending = undefined
      }
    }
  }

  // Reuse the existing ai-workflows adapter. Persist only the time of the
  // next check. No Action data or provider access enters the timer DO.
  const timer = await workflowScheduler({
    dir: resolve(dir, 'deadlines'),
    clock,
    stats,
    fault,
    signal: {
      next: () => next?.at,
      notify() {
        pending = enqueue(async () => {
          try {
            await reconcile(next && !next.window && next.at <= clock.now())
          } catch {
            // A failed attempt may have persisted a marker or committed
            // owner work. Retry once from those records, never the payload.
            stats.repairs++
            await reconcile()
          }
        })
      },
    },
  })

  // A failed change is retried on the next advance. A crash needs no local
  // memory. Reconstruct from durable state before accepting submissions.
  async function reconcile(armed = false) {
    dirty = true
    candidate = undefined
    uncertain = false
    next = await sweep(armed)
    await timer.recover()
    dirty = false
  }

  const unsubscribe = clock.subscribe(() =>
    run(async () => {
      if (dirty || uncertain) return reconcile()
      // The virtual test driver only moves physical alarms that are due.
      // A quiet interval sends no status probes to the timer object either.
      if (!next || next.at > clock.now()) return
      dirty = true
      await timer.tick()
      if (!stats.armed && !pending) {
        // Test supervisor observed a silent alarm loss. Restore the physical
        // timer from the retained pointer and let workerd deliver it.
        stats.repairs++
        await timer.recover()
      }
      dirty = false
    })
  )
  return {
    recover: () => run(reconcile),
    note(items, seq) {
      if (!items) uncertain = true
      // Each guarded batch carries the entire Pending snapshot. Responses
      // may arrive out of order. A newer one covers all earlier admissions.
      else if (BigInt(seq) > revision) {
        revision = BigInt(seq)
        candidate = earliest(items)
      }
    },
    flush: () =>
      run(async () => {
        if (dirty || uncertain) return reconcile()
        // An in-flight window covers new arrivals. Its owner claims through
        // the current time, including on missing output.
        if (!candidate || next?.window || (next && next.at <= candidate.at)) return
        next = candidate
        dirty = true
        await timer.recover()
        dirty = false
      }),
    async close() {
      unsubscribe()
      await tail
      await timer.close()
    },
  }
}
