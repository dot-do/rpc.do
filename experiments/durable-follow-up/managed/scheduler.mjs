import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// Reuse the timer behind ai-workflows' in-process DurableExecutionAdapter.
// Its native timers are disposable. The owner's pending index survives restarts.
if (!process.env.PRIMITIVES) throw Error('Set PRIMITIVES to the primitives.org.ai checkout')
const timer = resolve(process.env.PRIMITIVES, 'packages/ai-workflows/src/local-timer.ts')
const { setLocalTimeout, localDelay } = await import(pathToFileURL(timer).href)

// Advancing time only notifies registered timers. A worker that forgot to
// recover its pending index will see no wake even if the deadline passes.
export function virtualClock(start) {
  if (!Number.isSafeInteger(start)) throw RangeError('Invalid start time')
  let now = start
  const listeners = new Set()
  return {
    now: () => now,
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    async advanceTo(at) {
      if (!Number.isSafeInteger(at) || at < now) throw RangeError('Invalid clock advance')
      now = at
      await Promise.all([...listeners].map((recover) => recover()))
    },
  }
}

// Only arm the earliest deadline. The writer validates each delivery against
// the current obligation and consumes it atomically with the resulting changes.
export function scheduler({ store, clock = Date, deliver, onError = console.error }) {
  let closed = false
  let cancel
  let tail = Promise.resolve()

  async function scan(registered) {
    // A timer can already be in flight when a competing worker commits.
    // Present the observed wake key to the writer, even in that race.
    let previous
    if (registered && !closed && clock.now() >= registered.at) {
      await localDelay(0)
      if (closed) return
      await deliver(registered)
      previous = registered
    }
    while (!closed) {
      const pending = await store.get('Pending', 'index')
      if (closed) return
      let first
      for (const item of pending === null ? [] : pending.items) {
        if (!Number.isSafeInteger(item.at)) throw Error('Invalid wake deadline')
        if (!first || item.at < first.at) first = item
      }
      cancel?.()
      cancel = undefined
      if (!first) return
      const delay = first.at - clock.now()
      if (delay > 0) {
        // Wall time passing while a test clock is frozen must not start a
        // polling loop. A real clock that moved backwards needs a fresh scan.
        const wake = () => {
          if (!clock.subscribe || clock.now() >= first.at) return enqueue(first)
        }
        const stop = setLocalTimeout(() => wake()?.catch(onError), delay)
        const unsubscribe = clock.subscribe?.(wake)
        cancel = () => {
          stop()
          unsubscribe?.()
        }
        return
      }
      if (previous && previous.key === first.key && previous.at === first.at)
        throw Error('Delivery did not consume the due wake')
      // Overdue after a restart or a virtual jump. Still use a native timer.
      await localDelay(0)
      if (closed) return
      await deliver(first)
      previous = first
    }
  }

  // Serialize scans so a slow read cannot replace a newer timer. Each caller
  // awaits all due deliveries. A failed scan leaves the next recovery available.
  function enqueue(registered) {
    const result = tail.then(() => scan(registered))
    tail = result.catch(() => {})
    return result
  }
  return {
    recover: () => enqueue(),
    close() {
      closed = true
      cancel?.()
      return tail
    },
  }
}
