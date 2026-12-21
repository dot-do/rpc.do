// Run the existing ai-workflows state-machine timer adapter in its own
// SQLite DO. The v4 owner needs its own alarm for journal delivery.
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const runtime = createRequire(resolve(process.env.DOTDO_RUNTIME, 'package.json'))
const { Miniflare } = runtime('miniflare')
const { build } = runtime('esbuild')

async function bundle() {
  const source = resolve(
    process.env.PRIMITIVES,
    'packages/ai-workflows/src/state-machine/durable-object-adapter.ts'
  )
  const { outputFiles, metafile } = await build({
    entryPoints: [resolve(import.meta.dirname, 'workflow-entry.mjs')],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    metafile: true,
    conditions: ['browser'],
    mainFields: ['module', 'main'],
    alias: { 'ai-workflows/timers': source },
  })
  if (Object.keys(metafile.inputs).some((name) => name.includes('durable-execution-cloudflare')))
    throw Error('Unexpected Workflows adapter')
  return outputFiles[0].text
}

export async function workflowScheduler({ store, clock, stats, dir, fault, deliver, signal }) {
  const engine = new Miniflare({
    script: await bundle(),
    modules: true,
    cf: false,
    host: '127.0.0.1',
    port: 0,
    compatibilityDate: '2026-07-14',
    durableObjects: { TIMERS: { className: 'Timers', useSQLite: true } },
    durableObjectsPersist: dir,
    bindings: signal ? { SIGNAL: true } : {},
    serviceBindings: {
      async HOST(req) {
        const due = await req.json()
        if (signal) {
          const now = clock.now()
          if (due.length && due[0].at <= now) signal.notify()
          return Response.json({ now })
        }
        for (const item of due) await deliver(item)
        const pending = await store.get('Pending', 'index')
        return Response.json({ items: pending?.items ?? [], now: clock.now() })
      },
    },
  })
  const ns = await engine.getDurableObjectNamespace('TIMERS')
  const id = ns.idFromName('North/sales')
  let cold = true
  let interrupt = fault === 'lost-alarm'
  let silent = fault === 'silent-alarm-loss'
  stats.repairs = 0
  stats.timerSyncs = 0
  stats.timerControls = 0
  async function command(op) {
    if (op === 'sync') stats.timerSyncs++
    else stats.timerControls++
    const drop = op === 'tick' && silent
    if (drop) silent = false
    const response = await ns.get(id).fetch('http://timers/', {
      method: 'POST',
      body: JSON.stringify({ op, now: clock.now(), interrupt, drop, at: signal?.next() }),
    })
    if (response.status === 503 && op === 'sync') {
      interrupt = false
      stats.repairs++
      return null
    }
    if (!response.ok) throw Error('Scheduler error ' + response.status)
    return response.json()
  }

  async function tick() {
    const before = await command('tick')
    let after = before
    if (before.tick) {
      const limit = Date.now() + 10_000
      do {
        if (Date.now() > limit) throw Error('No alarm delivered')
        await delay(5)
        after = await command('status')
      } while (after.alarms === before.alarms)
    }
    record(after)
  }

  function record(after) {
    Object.assign(stats, {
      alarms: after.alarms,
      armed: after.armed,
      next: after.next,
      timerWrites: after.writes,
      timerReads: after.reads,
      timerAlarmMs: after.alarmMs,
      timerSyncMs: after.syncMs,
      alarmSettings: after.settings,
      alarmCancellations: after.cancellations,
    })
  }
  const unsubscribe = signal ? undefined : clock.subscribe(tick)
  async function recover() {
    let status = await command('sync')
    if (!status) {
      await delay(10)
      status = await command('sync')
      if (!status) throw Error('Alarm registration unavailable')
    }
    if (cold) stats.reopened = status.registered
    cold = false
    if (signal && (status.next === null || status.next > clock.now())) record(status)
    else await tick()
  }
  return {
    recover,
    tick,
    close() {
      unsubscribe?.()
      return engine.dispose()
    },
  }
}
