import { OversizedGroup } from './owner-batch.mjs'
import { createHash, randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const runtime = process.env.DOTDO_RUNTIME
if (!runtime) throw Error('Set DOTDO_RUNTIME to the prepared dotdo v4 packages/runtime directory')
const source = (file) => pathToFileURL(resolve(runtime, 'src', file)).href
const { connect } = await import(source('client.ts'))
// Use the provider built against v4's own pinned digital-objects dependency.
const { createDurableProvider } = await import(source('../node_modules/ai-database/dist/durable.js'))
const space = {
  tenant: 'North',
  ns: 'follow-up.example',
  env: 'test',
  branch: 'main',
  variant: 'control',
  order: 'strict',
  owners: ['sales'],
}

// Keep the service credential out of Program state. Only this fixture's trusted
// worker and observer have access to the underlying owner and its raw journal.
export async function startOwner(dir, token, auditor) {
  const { local } = await import(source('local.ts'))
  return local(dir, {
    spaces: [space],
    batch: true,
    expires: Date.now() + 3600_000,
    principals: [
      {
        actor: 'executor',
        session: randomUUID(),
        scopes: [space],
        write: true,
        operate: false,
        hash: createHash('sha256').update(token).digest('hex'),
      },
      ...(auditor
        ? [
            {
              actor: 'archive',
              session: randomUUID(),
              scopes: [space],
              write: false,
              operate: true,
              hash: createHash('sha256').update(auditor).digest('hex'),
            },
          ]
        : []),
    ],
  })
}

// Separate observer credential, never forwarded to a worker or RPC caller.
export function projection(url, auditor) {
  const client = connect(url, auditor)
  const source = client.owner(space, space.owners[0])
  return {
    status: source.status,
    sync: () => client.sync(space, { repair: false }),
    tasks: async () =>
      (await client.query([space], { kind: 'where', type: 'Task', where: {} })).rows.map((row) =>
        JSON.parse(row.data)
      ),
  }
}

export function connectOwner(url, token, send) {
  if (new URL(url).hostname !== '127.0.0.1') throw Error('Expected local dotdo owner')
  const client = connect(url, token, send)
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
      try {
        await owner.mutateBatch(commands, committed.gen)
        return result
      } catch (error) {
        // A lost response is ambiguous. Let the caller reconcile by Action key.
        if (optimistic && error.message === 'version_conflict') optimistic = false
        else if (error.message !== 'head_conflict') throw error
      }
    }
    throw Error('Owner contention limit reached')
  }

  // Observer only. Recovery uses point reads so it never scans protected data.
  async function history() {
    const { committed } = await owner.status()
    const rows = []
    let after = '0'
    while (after !== committed.seq) {
      const page = await owner.history(after)
      if (!page.length) throw Error('Incomplete owner journal')
      for (const row of page) {
        rows.push({ ...row, data: row.deleted ? null : JSON.parse(row.data) })
        after = row.seq
        if (after === committed.seq) break
      }
    }
    return rows
  }

  return { get, transaction, history }
}
