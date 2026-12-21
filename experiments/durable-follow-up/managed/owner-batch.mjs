// Bound each group to one authenticated Cap’n Web request or one private
// delivery window. Read our own staged writes in order. No provider I/O here.
// Dispatch only after the owner accepts all commands under the same head.
export function ownerBatch(store, insert) {
  // These promises are only a shortcut for siblings in this batch. A restart
  // still uses the owner's reservation and the original provider receipt.
  return Object.assign(groupTransactions(store, insert), {
    paid: new Map(),
    receipts: new Map(),
    confirm: groupTransactions(store, 'Task'),
  })
}

// Only before attempting any commit. Never split a submitted atomic write.
export class OversizedGroup extends Error {}

function groupTransactions(store, insert) {
  let queue = []
  async function flush() {
    const pending = queue
    queue = []
    while (pending.length) await submit(pending.splice(0, 16))
  }
  async function submit(group) {
    try {
      const keys = [
        { type: 'Grant', id: 'sales' },
        { type: 'Pending', id: 'index' },
        ...(insert === 'Action' ? [{ type: 'Defaults', id: 'sales' }] : []),
        ...[...new Set(group.map((job) => job.key))].map((id) => ({ type: 'Action', id })),
        ...[...new Set(group.map((job) => job.computation).filter(Boolean))].map((id) => ({
          type: 'Computation',
          id,
        })),
      ]
      const results = await store.transaction(
        async (tx) => {
          if (insert === 'Action' && group.length > 1 && tx.prefetch) {
            // Compute exact IDs behind the same admission and policy gates.
            // The normal pass still arbitrates reservations in request order.
            const ids = new Set()
            for (const job of group) {
              const preview = await job.apply(tx, true)
              if (preview?.prefetch) ids.add(preview.prefetch)
            }
            if (ids.size > 1) await tx.prefetch([...ids].map((id) => ({ type: 'Computation', id })))
          }
          const results = []
          for (const job of group) results.push(await job.apply(tx))
          return results
        },
        { keys, insert }
      )
      // Provider responses often arrive in different event-loop turns. Keep
      // one bounded confirmation batch outside the DO, after reservations
      // commit. Provider timeouts count as arrivals and leave charges fenced.
      const flights = results.filter((r) => r?.claim || r?.join || r?.lookup)
      if (flights.length > 1) {
        const ready = Promise.withResolvers()
        let remaining = flights.length
        const arrive = () => {
          if (--remaining === 0) ready.resolve()
          return ready.promise
        }
        for (const result of flights) result.arrive = arrive
      }
      group.forEach(({ resolve }, i) => resolve(results[i]))
    } catch (error) {
      if (group.length > 1 && error instanceof OversizedGroup) {
        const mid = Math.floor(group.length / 2)
        await submit(group.slice(0, mid))
        await submit(group.slice(mid))
        return
      }
      for (const { reject } of group) reject(error)
    }
  }
  return (apply, { key, computation }) =>
    new Promise((resolve, reject) => {
      if (!queue.length) setImmediate(flush)
      queue.push({ apply, key, computation, resolve, reject })
    })
}
