import { randomUUID } from 'node:crypto'
import { OversizedGroup } from './owner-batch.mjs'

export const space = {
  tenant: 'North',
  ns: 'follow-up.example',
  env: 'test',
  branch: 'main',
  variant: 'control',
  order: 'strict',
  owners: ['sales'],
}

// Same head-guarded transaction in the executor and in the owning DO.
// Only the binding to the durable provider changes.
export function ownerStore(client, createDurableProvider, onPending) {
  const owner = client.owner(space, space.owners[0])
  const provider = (source) =>
    createDurableProvider({ client: source, scope: space, route: () => space.owners[0] })
  const current = provider(client)
  async function get(type, id, reader = current) {
    const row = await reader.get(type, id)
    if (!row) return null
    const { $type, $id, ...data } = row
    return data
  }

  // The same ai-database provider checks each prefetched Version against
  // the authenticated scope and the requested key. Nothing survives a retry.
  async function snapshot(keys, reads) {
    if (!keys.length || !owner.getMany) return owner.status()
    const { committed, rows } = await owner.getMany(keys).catch((error) => {
      if (error.message === 'batch_too_large') throw new OversizedGroup('Read group exceeds 1 MiB')
      throw error
    })
    if (!Array.isArray(rows) || rows.length !== keys.length) throw Error('Incomplete owner response')
    const byKey = new Map()
    for (const [i, { type, id }] of keys.entries()) {
      const row = rows[i]
      if (row !== null && (!row || row.gen !== committed.gen || BigInt(row.seq) > BigInt(committed.seq)))
        throw Error('Unexpected owner version')
      byKey.set(JSON.stringify([type, id]), row)
    }
    const reader = provider({ owner: () => ({ get: (type, id) => byKey.get(JSON.stringify([type, id])) }) })
    for (const { type, id } of keys) reads.set(JSON.stringify([type, id]), await get(type, id, reader))
    return { committed }
  }

  // The callback may run again. Do no provider I/O or timer registration here.
  // A head guard on the first write protects every read in the same-owner batch.
  async function transaction(fn, { insert, keys = [] } = {}) {
    let optimistic = Boolean(insert) && !(owner.getMany && insert === 'Action')
    for (let attempt = 0; attempt < 16; attempt++) {
      const writes = new Map()
      const reads = new Map()
      const { committed } = await snapshot(keys, reads)
      const absent = new Set()
      const result = await fn({
        // The final head guard covers these reads, including a read-only retry.
        prefetch: owner.getMany ? (keys) => snapshot(keys, reads) : undefined,
        async get(type, id) {
          const key = JSON.stringify([type, id])
          const pending = writes.get(key)
          if (pending) return JSON.parse(pending.data)
          // New keys can prove absence at commit. A conflicting batch rolls
          // back in full and retries with point reads for the existing keys.
          if (optimistic && type === insert) {
            absent.add(key)
            return null
          }
          if (!reads.has(key)) reads.set(key, await get(type, id))
          const row = reads.get(key)
          if ((type === insert || type === 'Computation') && !row) absent.add(key)
          return structuredClone(row)
        },
        put(type, id, value) {
          if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Expected a document')
          writes.set(JSON.stringify([type, id]), { type, id, data: JSON.stringify(value) })
        },
      })
      if (optimistic && [...absent].some((key) => !writes.has(key))) {
        optimistic = false
        continue
      }
      if (!writes.size) {
        if ((await owner.status()).committed.digest === committed.digest) return result
        continue
      }
      // Distinct attempts must contend on the head, never replay a rival's
      // receipt and both think they won the right to call a provider.
      const nonce = randomUUID()
      const commands = [...writes.values()].map((write, step) => ({
        ...write,
        act: nonce,
        key: nonce,
        step,
        event: 'recorded',
        ...(absent.has(JSON.stringify([write.type, write.id])) && { expected: '0' }),
        ...(step === 0 && { expectedHead: committed }),
      }))
      // Leave room for the gateway envelope and fixture actor/session on
      // every command. Regroup independent jobs only before submitting.
      if (keys.length && Buffer.byteLength(JSON.stringify(commands)) > 500 * 1024)
        throw new OversizedGroup('Write group exceeds local byte budget')
      const pending = onPending && writes.get('["Pending","index"]')
      let receipts
      try {
        receipts = await owner.mutateBatch(commands, committed.gen)
      } catch (error) {
        // A lost response is ambiguous. Let the caller reconcile by Action key.
        if (optimistic && error.message === 'version_conflict') optimistic = false
        else if (error.message !== 'head_conflict') {
          if (pending) onPending() // The owner may have committed. Reconcile once.
          throw error
        }
        continue
      }
      if (pending) onPending(JSON.parse(pending.data).items, receipts.at(-1).seq)
      return result
    }
    throw Error('Owner contention limit reached')
  }

  return { get, transaction }
}
