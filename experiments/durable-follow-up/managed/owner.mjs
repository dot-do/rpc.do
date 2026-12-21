import { ownerStore, space } from './owner-store.mjs'
import { createHash, randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const runtime = process.env.DOTDO_RUNTIME
if (!runtime) throw Error('Set DOTDO_RUNTIME to the prepared dotdo v4 packages/runtime directory')
const source = (file) => pathToFileURL(resolve(runtime, 'src', file)).href
const { connect } = await import(source('client.ts'))
// Use the provider built against v4's own pinned digital-objects dependency.
const { createDurableProvider } = await import(source('../node_modules/ai-database/dist/durable.js'))
// Keep the service credential out of Program state. Only this fixture's trusted
// worker and observer have access to the underlying owner and its raw journal.
export async function startOwner(dir, token, auditor, { ownerWake = false, meter } = {}) {
  const bundle =
    ownerWake || meter
      ? await (await import('./owner-bundle.mjs')).ownerBundle(ownerWake, Boolean(meter))
      : undefined
  const { local } = await import(source('local.ts'))
  return local(
    dir,
    {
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
    },
    0,
    false,
    bundle,
    {},
    meter?.handleRuntimeStdio
  )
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

export function connectOwner(url, token, send, onPending) {
  if (new URL(url).hostname !== '127.0.0.1') throw Error('Expected local dotdo owner')
  const client = connect(url, token, send)
  const owner = client.owner(space, space.owners[0])
  const { get, transaction } = ownerStore(client, createDurableProvider, onPending)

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

  async function wake(through) {
    const response = await (send ?? fetch)(new URL('/v1/wake', url), {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ scope: space, owner: space.owners[0], through }),
    })
    if (!response.ok) throw Error('Owner wake failed: ' + (await response.text()).slice(0, 128))
    return response.json()
  }
  return { get, transaction, history, wake }
}
