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
    const { storage } = state
    this.timers = createDurableObjectStateMachineStorage({
      get: (key) => storage.get(key),
      put: async (key, value) => {
        await storage.put(key, value)
        this.writes++
      },
      getAlarm: () => storage.getAlarm(),
      setAlarm: (at) => storage.setAlarm(at),
      deleteAlarm: () => storage.deleteAlarm(),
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
      return
    }
    if (first.wake === prior?.event.item.wake && (await this.state.storage.getAlarm()) !== null) return
    // This harness can freeze 1 ms before a deadline. Park short delays
    // until tick moves the physical alarm forward on a virtual advance.
    await this.timers.scheduleTimer(machine, {
      id: 'earliest',
      fireAt: Date.now() + Math.max(60_000, first.at - now),
      event: { type: 'wake', item: first },
    })
  }

  async alarm() {
    await this.state.blockConcurrencyWhile(async () => {
      const current = await this.timers.getTimers(machine)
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
    })
  }

  async fetch(req) {
    const { op, now, interrupt } = await req.json()
    return this.state.blockConcurrencyWhile(async () => {
      const current = await this.timers.getTimers(machine)
      const registered = current.length
      if (op === 'sync') {
        await this.sync(current, await this.host([]))
        if (interrupt && (await this.state.storage.getAlarm()) !== null) {
          // Drop only the physical alarm, leaving the adapter checkpoint.
          await this.state.storage.deleteAlarm()
          return new Response(null, { status: 503 })
        }
      }
      const timers = await this.timers.getTimers(machine)
      const armed = (await this.state.storage.getAlarm()) !== null
      const next = timers.reduce((at, t) => Math.min(at, t.event.item.at), Infinity)
      const tick = op === 'tick' && armed && next <= now
      // Virtual time can only accelerate an already registered alarm. All
      // deliveries originate in workerd's alarm(), even for overdue waits.
      if (tick) await this.state.storage.setAlarm(Date.now() + 1)
      return Response.json({
        registered,
        armed,
        next: timers.length ? next : null,
        alarms: this.alarms,
        writes: this.writes,
        tick,
      })
    })
  }
}

// No public control surface. The harness uses its private namespace binding.
export default { fetch: () => new Response(null, { status: 404 }) }
