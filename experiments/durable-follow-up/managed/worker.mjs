// Local harness. Only capabilities, run, findOrCreate and replay are visible over RPC.
// Clock advances and fault injection are private to the parent test process.
import { once } from 'node:events'
import { createServer } from 'node:http'
import { RpcTarget, nodeHttpBatchRpcResponse } from 'capnweb'
import { connectOwner } from './owner.mjs'
import { ownerBatch } from './owner-batch.mjs'
import { policy } from './computation.mjs'
import { isOwnerWait } from './execution.mjs'
import { actions } from './actions.mjs'
import { scheduler, virtualClock } from './scheduler.mjs'

const [config] = await once(process, 'message')
const { owner, provider, credential, fault, now, reader, executor, delivery, dir } = config
const clock = virtualClock(now)
const stats = {
  ownerCalls: 0,
  ownerMs: 0,
  ownerWakes: 0,
  ownerBatches: 0,
  ownerReads: 0,
  reads: 0,
  batches: 0,
  deliveries: 0,
  accepted: 0,
  lookups: 0,
  reopened: 0,
}
const deadlines = config.deadlines && reader && delivery === 'pipeline' && config.ownerWake
const store = connectOwner(
  owner.url,
  owner.token,
  async (url, init) => {
    stats.ownerCalls++
    if (url.pathname === '/v1/get-many') stats.ownerReads++
    if (url.pathname === '/v1/batch') stats.ownerBatches++
    if (url.pathname === '/v1/get' && JSON.parse(init.body).type === 'Opportunity') stats.reads++
    const start = performance.now()
    try {
      return await fetch(url, init)
    } finally {
      stats.ownerMs += performance.now() - start
    }
  },
  deadlines ? (...args) => timers.note(...args) : undefined
)

function crash() {
  process.kill(process.pid, 'SIGKILL')
}

const options = {
  store,
  clock,
  reader,
  async judge(input, lookup = false) {
    const response = await fetch(new URL(lookup ? '/receipt' : '/', provider.url), {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: { authorization: 'Bearer ' + provider.token, 'content-type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (!response.ok) throw Error('Unconfirmed judgment')
    const result = await response.json()
    if (!lookup && fault === 'after-charge') crash()
    return result
  },
  async afterWait() {
    if (fault === 'before-registration') crash()
    if (delivery === 'direct') await timers.recover()
  },
}
const second = executor === 'workflow'
if (second) options.interpret = (await import('./workflow-reader.mjs')).runWorkflowPlan
if (second || delivery === 'pipeline') {
  options.receipt = async (input) => {
    stats.lookups++
    return options.judge(input, true)
  }
}
const service = actions(options)
let schedule = scheduler
if (reader && delivery === 'pipeline') schedule = (await import('./pipeline.mjs')).pipelineScheduler
else if (reader && second) schedule = (await import('./workflow.mjs')).workflowScheduler
let unavailable = fault === 'unavailable-once'
const timers = await schedule({
  store,
  clock,
  dir,
  fault,
  stats,
  deadlines,
  ...(config.ownerWake &&
    reader &&
    delivery === 'pipeline' && {
      isOwnerWait,
      async wakeOwner(now) {
        stats.ownerWakes++
        if (unavailable) {
          unavailable = false
          throw Error('Temporary owner outage')
        }
        const result = await store.wake(now)
        stats.accepted += result.accepted
        stats.deliveries += result.accepted
        if (fault === 'after-commit') crash()
        return result
      },
    }),
  async deliverGroup(items) {
    const batch = ownerBatch(store, 'Task')
    const accepted = await Promise.all(items.map((item) => service.deliver(item, batch)))
    stats.deliveries += items.length
    stats.accepted += accepted.filter(Boolean).length
    if (fault === 'after-commit') crash()
  },
  async deliver(item) {
    stats.deliveries++
    if (await service.deliver(item)) stats.accepted++
    if (fault === 'after-commit') crash()
  },
})
if (reader) await timers.recover()

class Target extends RpcTarget {
  #batch = ownerBatch(store, 'Action')
  capabilities() {
    return {
      executor,
      delivery,
      ...(reader && delivery === 'pipeline' && { computation: policy }),
      run: 'program/1',
      reader: reader ? 'follow-up/1' : null,
      maxWaitDays: 400,
    }
  }
  run(plan, key) {
    if (delivery !== 'pipeline' && plan?.computation !== undefined) return { state: 'unsupported' }
    const result = service.run(plan, key, false, plan?.computation ? this.#batch : undefined)
    return deadlines ? result.finally(timers.flush) : result
  }
  findOrCreate(plan) {
    if (delivery !== 'pipeline') return { state: 'unsupported' }
    const result = service.findOrCreate(plan)
    return deadlines ? result.finally(timers.flush) : result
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
async function shutdown() {
  server.close()
  await timers.close()
  process.exit()
}
process.once('SIGTERM', shutdown)
process.once('disconnect', shutdown)
process.send({ url: 'http://127.0.0.1:' + server.address().port + '/rpc' })
