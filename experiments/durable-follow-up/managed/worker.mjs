// Local harness. Only capabilities, run and replay are visible over RPC.
// Clock advances and fault injection are private to the parent test process.
import { once } from 'node:events'
import { createServer } from 'node:http'
import { RpcTarget, nodeHttpBatchRpcResponse } from 'capnweb'
import { connectOwner } from './owner.mjs'
import { actions } from './actions.mjs'
import { scheduler, virtualClock } from './scheduler.mjs'

const [config] = await once(process, 'message')
const { owner, provider, credential, fault, now, reader } = config
const clock = virtualClock(now)
const stats = { reads: 0, batches: 0, deliveries: 0, accepted: 0 }
const store = connectOwner(owner.url, owner.token, async (url, init) => {
  if (url.pathname === '/v1/get' && JSON.parse(init.body).type === 'Opportunity') stats.reads++
  return fetch(url, init)
})

function crash() {
  process.kill(process.pid, 'SIGKILL')
}

const service = actions({
  store,
  clock,
  reader,
  async judge(input) {
    const response = await fetch(provider.url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: { authorization: 'Bearer ' + provider.token, 'content-type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (!response.ok) throw Error('Unconfirmed judgment')
    return response.json()
  },
  async afterWait() {
    if (fault === 'before-registration') crash()
    await timers.recover()
  },
})
const timers = scheduler({
  store,
  clock,
  async deliver(item) {
    stats.deliveries++
    if (await service.deliver(item)) stats.accepted++
    if (fault === 'after-commit') crash()
  },
})
if (reader) await timers.recover()

class Target extends RpcTarget {
  capabilities() {
    return { run: 'program/1', reader: reader ? 'follow-up/1' : null, maxWaitDays: 400 }
  }
  run(plan, key) {
    return service.run(plan, key)
  }
  replay(key) {
    return service.history(key)
  }
}
const server = createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/rpc' || req.headers.authorization !== 'Bearer ' + credential) {
    res.writeHead(401).end()
    return
  }
  stats.batches++
  try {
    await nodeHttpBatchRpcResponse(req, res, new Target())
  } catch {
    res.destroy()
  }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
process.on('message', async ({ at }) => {
  try {
    if (at !== undefined) await clock.advanceTo(at)
    process.send({ ...stats })
  } catch (error) {
    process.send({ error: error.stack })
  }
})
process.on('disconnect', () => process.exit())
process.send({ url: 'http://127.0.0.1:' + server.address().port + '/rpc' })
