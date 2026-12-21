import { fork } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { client, bind } from './client.mjs'
import { connectOwner, startOwner, projection } from './owner.mjs'
import { program } from './program.mjs'
import { startProvider } from './provider.mjs'

export const start = Date.parse('2026-12-19T09:00Z')
export const day = 86_400_000
export const hop = start + 365 * day
export const due = Date.parse('2028-01-17T09:00Z')
export const input = {
  id: 'O7',
  revision: 1,
  note: "We're frozen through 2027. Please pick this up on 17 January 2028.",
}
export const artifact = program()

// The observer controls the services, clock and grant. The child receives no
// key, deadline, continuation or business data on boot.
export async function fixture(t, options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'follow-up-v4-'))
  const auditor = options.audit ? randomUUID() : undefined
  const credential = randomUUID(),
    ownerToken = randomUUID(),
    providerToken = randomUUID()
  const provider = await startProvider(dir, providerToken)
  const sender = new DatabaseSync(join(dir, 'sender.sqlite'))
  sender.exec('CREATE TABLE requests (key TEXT PRIMARY KEY, body TEXT NOT NULL)')
  const pending = (key) => JSON.parse(sender.prepare('SELECT body FROM requests WHERE key=?').get(key).body)
  const save = (key, request) => {
    sender.prepare('INSERT OR IGNORE INTO requests VALUES (?,?)').run(key, JSON.stringify(request))
    if (JSON.stringify(pending(key)) !== JSON.stringify(request)) throw Error('Sender key conflict')
  }
  let owner, store
  const children = new Set()
  t.after(async () => {
    await Promise.all(
      [...children].map((child) => {
        const stopped = once(child, 'exit')
        child.kill()
        return stopped
      })
    )
    await Promise.all([owner?.close(), provider.close()])
    sender.close()
    await rm(dir, { recursive: true, force: true })
  })
  async function restart(offline) {
    await owner?.close()
    if (offline) await offline(join(dir, 'archive'))
    owner = await startOwner(dir, ownerToken, auditor, options)
    store = connectOwner(owner.url, ownerToken)
  }
  await restart()
  await store.transaction(async (tx) => {
    tx.put('Defaults', 'sales', { next: 7, mode: 'private', artifact, model: 'model@1', ...options.defaults })
    tx.put('Grant', 'sales', {
      read: true,
      execute: true,
      revision: 1,
      units: 1,
      tasks: 1,
      steps: 200,
      allowTask: true,
      expires: start + 400 * day,
      ...options.grant,
    })
    tx.put('Opportunity', 'O7', { id: 'O7', revision: 1, owner: 'Pat', closed: false, contactAllowed: true })
  })
  const change = (type, id, patch) =>
    store.transaction(async (tx) => {
      tx.put(type, id, { ...(await tx.get(type, id)), ...patch })
    })

  async function boot({
    now = start,
    fault,
    reader = true,
    executor = 'local',
    reuseEngine = false,
    ownerWake = options.ownerWake,
    deadlines = options.deadlines,
  } = {}) {
    if (!['local', 'workflow'].includes(executor)) throw Error('Unknown executor')
    const delivery = options.delivery ?? 'direct'
    if (!['direct', 'pipeline'].includes(delivery)) throw Error('Invalid delivery policy')
    if (deadlines && (!ownerWake || delivery !== 'pipeline')) throw Error('Deadlines require owner pipeline')
    const child = fork(new URL('./worker.mjs', import.meta.url), [], { execArgv: [] })
    children.add(child)
    const exit = once(child, 'exit').then(([, signal]) => {
      children.delete(child)
      return signal
    })
    async function command(message) {
      const reply = once(child, 'message')
      child.send(message)
      const result = await Promise.race([reply, exit])
      if (!Array.isArray(result)) throw Error('Worker exited: ' + result)
      if (result[0].error) throw Error(result[0].error)
      return result[0]
    }
    const { url } = await command({
      now,
      fault,
      reader,
      executor,
      delivery,
      ownerWake: ownerWake === true,
      deadlines: deadlines === true,
      dir:
        delivery === 'pipeline'
          ? join(dir, 'pipeline')
          : join(dir, 'workflow', reuseEngine ? 'persistent' : randomUUID()),
      credential,
      owner: { url: owner.url, token: ownerToken },
      provider: { url: provider.url, token: providerToken },
    })
    const rpc = client(url, credential)
    return {
      url,
      rpc,
      exit,
      submit: reader && (await bind(rpc, artifact, save)),
      stats: () => command({}),
      advance: (at) => command({ at }),
      stop: () => {
        child.kill()
        return exit
      },
    }
  }
  return {
    boot,
    change,
    restart,
    pending,
    audit: auditor && (() => projection(owner.url, auditor)),
    observe: (send) => connectOwner(owner.url, ownerToken, send),
    charges: provider.charges,
    get: (type, id) => store.get(type, id),
    history: () => store.history(),
    action: (key = 'R4') => store.get('Action', key),
  }
}
