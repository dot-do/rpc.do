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
  const current = createDurableProvider({ client, scope: space, route: () => space.owners[0] })
  async function get(type, id) {
    const row = await current.get(type, id)
    if (!row) return null
    const { $type, $id, ...data } = row
    return data
  }

  // The callback may run again. Do no provider I/O or timer registration here.
  // A head guard on the first write protects every read in the same-owner batch.
  async function transaction(fn) {
    for (let attempt = 0; attempt < 16; attempt++) {
      const { committed } = await owner.status()
      const writes = new Map()
      const result = await fn({
        async get(type, id) {
          const pending = writes.get(JSON.stringify([type, id]))
          return pending ? JSON.parse(pending.data) : get(type, id)
        },
        put(type, id, value) {
          if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Expected a document')
          writes.set(JSON.stringify([type, id]), { type, id, data: JSON.stringify(value) })
        },
      })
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
        ...(step === 0 && { expectedHead: committed }),
      }))
      try {
        await owner.mutateBatch(commands, committed.gen)
        return result
      } catch (error) {
        // A lost response is ambiguous. Let the caller reconcile by Action key.
        if (error.message !== 'head_conflict') throw error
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
