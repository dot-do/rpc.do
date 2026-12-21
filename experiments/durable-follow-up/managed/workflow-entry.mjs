// One scheduler per namespace. No provider credentials or Program bytes enter
// this object. The owner is authoritative even if this entire directory is lost.
import { createDurableObjectStateMachineStorage } from 'ai-workflows/timers'

const machine = 'pending'
export class Timers {
  constructor(state, env) {
    this.state = state
    this.env = env
    this.alarms = 0
    // Count adapter writes, separately from the harness moving time forward.
    this.writes = 0
    this.reads = 0
    this.settings = 0
    this.cancellations = 0
    this.alarmMs = 0
    this.syncMs = 0
    this.controlReads = 0
    const { storage } = state
    this.timers = createDurableObjectStateMachineStorage({
      get: (key) => {
        this.reads++
        return storage.get(key)
      },
      put: async (key, value) => {
        await storage.put(key, value)
        this.writes++
      },
      getAlarm: () => storage.getAlarm(),
      setAlarm: (at) => {
        this.settings++
        return storage.setAlarm(at)
      },
      deleteAlarm: () => {
        this.cancellations++
        return storage.deleteAlarm()
      },
    })
  }

  async host(due) {
    const response = await this.env.HOST.fetch('http://owner/', {
      method: 'POST',
      body: JSON.stringify(due),
    })
    if (!response.ok) throw Error('Owner unavailable')
    return response.json()
  }

  // The owner already stores the full set. One durable pointer is enough
  // to discover the next due group. Never rewrite it for a later arrival.
  async sync(current, { items, now }) {
    const [prior] = current
    let first
    for (const item of items) {
      if (!Number.isSafeInteger(item.at)) throw Error('Invalid wake deadline')
      if (!first || item.at < first.at) first = item
    }
    if (!first) {
      if (prior) await this.timers.cancelTimer(machine, prior.id)
      return []
    }
    if (first.wake === prior?.event.item.wake && (await this.state.storage.getAlarm()) !== null)
      return current
    // This harness can freeze 1 ms before a deadline. Park short delays
    // until tick moves the physical alarm forward on a virtual advance.
    const timer = {
      id: 'earliest',
      fireAt: Date.now() + Math.max(60_000, first.at - now),
      event: { type: 'wake', item: first },
    }
    await this.timers.scheduleTimer(machine, timer)
    return [timer]
  }

  async alarm() {
    await this.state.blockConcurrencyWhile(async () => {
      const start = Date.now()
      const current = await this.timers.getTimers(machine)
      if (this.env.SIGNAL) {
        // Signal only. Leave the checkpoint until the supervised executor has
        // processed the window and synced the next deadline. It reconciles
        // on every boot even if it died after accepting this notification.
        const item = current[0]?.event.item
        if (item) {
          const { now } = await this.host([item])
          if (now < item.at) await this.sync(current, { items: [item], now })
        }
        this.alarms++
        this.alarmMs += Date.now() - start
        return
      }
      const { now, items } = await this.host([])
      // A previously armed duplicate may still arrive after a peer commits.
      // Include that exact wake and any other obligations due at this time.
      const armed = current[0]?.event.item
      const due = items.filter((item) => item.at <= now)
      if (armed && armed.at <= now && !due.some((item) => item.wake === armed.wake)) due.unshift(armed)
      // Only the guarded owner can consume a wait. Refresh from that owner
      // after the batch, including changes made by a competing worker.
      const next = await this.host(due)
      await this.sync(current, next)
      this.alarms++
      this.alarmMs += Date.now() - start
    })
  }

  async fetch(req) {
    const { op, now, interrupt, drop, at } = await req.json()
    return this.state.blockConcurrencyWhile(async () => {
      const start = Date.now()
      const reads = this.reads
      const current = await this.timers.getTimers(machine)
      const registered = current.length
      let timers = current
      if (op === 'sync') {
        const source = this.env.SIGNAL
          ? { items: at == null ? [] : [{ at, wake: 'inbox/' + at }], now }
          : await this.host([])
        timers = await this.sync(current, source)
        if (interrupt && (await this.state.storage.getAlarm()) !== null) {
          // Drop only the physical alarm, leaving the adapter checkpoint.
          await this.state.storage.deleteAlarm()
          return new Response(null, { status: 503 })
        }
      }
      if (drop) await this.state.storage.deleteAlarm()
      const armed = (await this.state.storage.getAlarm()) !== null
      const next = timers.reduce((at, t) => Math.min(at, t.event.item.at), Infinity)
      const tick = op === 'tick' && armed && next <= now
      // Virtual time can only accelerate an already registered alarm. All
      // deliveries originate in workerd's alarm(), even for overdue waits.
      if (tick) await this.state.storage.setAlarm(Date.now() + 1)
      if (op === 'sync') this.syncMs += Date.now() - start
      else this.controlReads += this.reads - reads
      return Response.json({
        registered,
        armed,
        next: timers.length ? next : null,
        alarms: this.alarms,
        writes: this.writes,
        reads: this.reads - this.controlReads,
        alarmMs: this.alarmMs,
        syncMs: this.syncMs,
        settings: this.settings,
        cancellations: this.cancellations,
        tick,
      })
    })
  }
}

// No public control surface. The harness uses its private namespace binding.
export default { fetch: () => new Response(null, { status: 404 }) }
