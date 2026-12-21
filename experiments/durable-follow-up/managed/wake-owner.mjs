// Bound by the local esbuild entry. Only the trusted executor can supply the
// fixture clock. All code, keys, effects and authorization come from this owner.
import { Owner as RuntimeOwner } from 'runtime-entry'
import { createDurableProvider } from 'ai-database/durable'
import { scopeKey } from 'digital-objects/durable-contract'
import { ownerStore, space } from './owner-store.mjs'
import { OversizedGroup } from './owner-batch.mjs'
import { checkpoint, decideWait, retainedBy, isOwnerWait } from './execution.mjs'
import { runWorkflowPlan } from './workflow-reader.mjs'

const retained = retainedBy(new Set(APPROVED_PROGRAMS))

// The interpreter asks for evidence and current records only after passing
// that Action's checks. Deduplicate those requests within one microtask.
// Each group gets its own current read grant. Nothing is cached across turns.
function batchReads(getMany) {
  let current
  return (type, id) => {
    if (!current) {
      const keys = new Map()
      const rows = Promise.resolve().then(async () => {
        current = undefined
        const requested = [...keys.values()]
        const result = await getMany(requested).catch((error) => {
          if (error.message === 'batch_too_large') throw new OversizedGroup('Read group exceeds 1 MiB')
          throw error
        })
        if (result.rows.length !== requested.length) throw Error('incomplete_read')
        return new Map([...keys.keys()].map((key, i) => [key, result.rows[i]]))
      })
      current = { keys, rows }
    }
    const key = JSON.stringify([type, id])
    current.keys.set(key, { type, id })
    return current.rows.then((rows) => rows.get(key))
  }
}

export class WakeOwner extends RuntimeOwner {
  async wake(route, through, caller) {
    if (scopeKey(route) !== scopeKey(space) || route.owner !== space.owners[0] || caller.actor !== 'executor')
      throw Error('forbidden')
    // Selection is a hint. The guarded transaction rereads Pending and each
    // selected Action. A competing worker may already have consumed the wake.
    let committed
    const port = {
      get: batchReads((keys) => this.getMany(route, keys)),
      getMany: async (keys) => {
        const result = await this.getMany(route, keys)
        committed = result.committed
        return result
      },
      status: async () => {
        committed = await this.head(route)
        return { committed }
      },
      mutateBatch: async (commands, generation) => {
        const receipts = await this.mutateBatch(
          route,
          commands.map((c) => ({ ...c, ...caller })),
          generation
        )
        committed = receipts.at(-1)
        return receipts
      },
    }
    const store = ownerStore({ owner: () => port }, createDurableProvider)
    const pending = { type: 'Pending', id: 'index' }
    const initial = await port.getMany([pending])
    const row = initial.rows[0]
    const items = row && !row.deleted ? JSON.parse(row.data).items : []
    const due = items.filter((item) => item.at <= through)
    // Starts and unconfirmed payments stay with the outer executor. This
    // reader has no provider binding or ability to reserve new paid work.
    const selected = []
    for (const item of due) {
      if (selected.length === 16 || !isOwnerWait(item)) break
      selected.push(item)
    }
    if (!selected.length) return { accepted: 0, more: due.length > 0, committed }

    if (new Set(selected.map((item) => item.key)).size !== selected.length) throw Error('duplicate_wait')
    while (selected.length) {
      const keys = [
        pending,
        { type: 'Grant', id: 'sales' },
        ...selected.map((item) => ({ type: 'Action', id: item.key })),
      ]
      try {
        const result = await store.transaction(
          async (tx) => {
            const grant = await tx.get('Grant', 'sales')
            const current = (await tx.get('Pending', 'index'))?.items ?? []
            const ready = selected.filter((item) =>
              current.some((w) => w.key === item.key && w.wake === item.wake && w.at === item.at)
            )
            const decisions = await Promise.allSettled(
              ready.map(async (item) => {
                const a = await tx.get('Action', item.key)
                if (!a || !(await decideWait(tx, a, item, grant, through, runWorkflowPlan, retained)))
                  throw Error('inconsistent_wait')
                return a
              })
            )
            const failure = decisions.find((r) => r.status === 'rejected')
            if (failure) throw failure.reason
            for (const { value: a } of decisions) await checkpoint(tx, a)
            const accepted = decisions.length
            const remaining = (await tx.get('Pending', 'index'))?.items ?? []
            return { accepted, more: remaining.some((item) => item.at <= through) }
          },
          { keys, insert: 'Task' }
        )
        return { ...result, committed }
      } catch (error) {
        if (!(error instanceof OversizedGroup) || selected.length === 1) throw error
        selected.length = Math.floor(selected.length / 2)
      }
    }
  }
}
