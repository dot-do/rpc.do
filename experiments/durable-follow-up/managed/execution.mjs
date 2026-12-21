import { createHash } from 'node:crypto'
import { matches } from './computation.mjs'
const day = 86_400_000
const sleepLimit = 365 * day
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const retainedBy = (approved) => (a) =>
  approved.has(a.artifact) && digest(a.artifact) === a.pin && JSON.parse(a.artifact).reader === 'follow-up/1'
const validKey = (k) => typeof k === 'string' && /^R[0-9]{1,12}$/.test(k)
const ref = ({ id, state, rev, due }) => ({ id, state, rev, due })
const pause = Symbol('checkpoint')

// The index is scoped to this small single-writer namespace. No history scan
// or opportunity read is required to recover a missing timer.
async function checkpoint(tx, a) {
  const pending = (await tx.get('Pending', 'index')) ?? { items: [] }
  pending.items = pending.items.filter((item) => item.key !== a.key)
  if (a.wait) {
    if (a.computation) a.wait.computation = true
    pending.items.push(a.wait)
  }
  tx.put('Pending', 'index', pending)
  tx.put('Action', a.key, a)
}

function stop(a, state) {
  a.state = state
  throw pause
}

// Interpret the pinned code only for execution/resumption. Rebuilding locals
// consumes instructions, but a recorded result never consumes a provider call.
async function drive(tx, a, grant, now, interpret, join) {
  const plan = JSON.parse(a.artifact)
  const dispatch = async ({ op, args: [arg], label, occurrence }) => {
    const step = 'North/' + a.id + '/' + label + '/' + occurrence
    switch (op) {
      case 'request':
        return a.input
      case 'ai.reconnectRequest': {
        if (a.computation && a.state === 'waiting') {
          if (!a.judgment || a.attempt !== step || !matches(a, await tx.get('Computation', a.computation.id)))
            stop(a, 'held')
        }
        if (a.judgment) {
          if (step !== a.attempt || arg !== a.input.note) throw Error('Conflicting judgment')
          return a.judgment
        }
        if (!join || a.attempt) throw Error('Unresolved attempt')
        const reserve = () => {
          if (a.remaining.units < 1 || !Number.isSafeInteger(grant.units) || grant.units < 1)
            stop(a, 'exhausted')
          a.remaining.units--
        }
        if (a.computation) {
          const value = await join(tx, a, step, now, reserve)
          if (value) return value
        } else {
          reserve()
          a.attempt = step
        }
        return stop(a, 'reserved')
      }
      case 'until': {
        a.due = Date.parse(arg + 'T09:00:00Z')
        if (!Number.isSafeInteger(a.due) || a.due >= a.remaining.deadline) stop(a, 'exhausted')
        if (now < a.due) {
          const at = Math.min(a.due, now + sleepLimit)
          a.wait = { key: a.key, at, wake: step + '/' + at }
          stop(a, 'waiting')
        }
        return now
      }
      case 'opportunities.current': {
        if (arg !== a.input.id) throw Error('Out of scope')
        const o = await tx.get('Opportunity', arg)
        if (
          o?.id !== arg ||
          !Number.isSafeInteger(o.revision) ||
          typeof o.closed !== 'boolean' ||
          typeof o.contactAllowed !== 'boolean' ||
          typeof o.owner !== 'string' ||
          !o.owner.trim()
        )
          stop(a, 'held')
        a.observation = o
        return o
      }
      case 'tasks.findOrCreate': {
        // The head guard covers the grant, the fresh observation and the
        // budget. A concurrent change retries the entire decision on new data.
        const o = a.observation
        if (o.id !== arg || o.closed || !o.contactAllowed) throw Error('Not eligible')
        if (
          a.remaining.tasks < 1 ||
          grant.allowTask !== true ||
          !Number.isSafeInteger(grant.tasks) ||
          grant.tasks < 1
        )
          stop(a, 'exhausted')
        const id = 'reconnect/' + arg + '/' + a.key
        const prior = await tx.get('Task', id)
        if (prior) stop(a, 'held') // an unexplained receipt needs reconciliation
        a.remaining.tasks--
        a.receipt = id
        a.effect = step
        tx.put('Task', id, {
          id,
          action: a.id,
          opportunity: arg,
          assignee: o.owner,
          evidence: a.judgment.evidence,
        })
        return 'task'
      }
      default:
        throw Error('Unsupported operation')
    }
  }
  a.grantRevision = grant?.revision ?? null
  try {
    if (
      grant?.execute !== true ||
      grant.read !== true ||
      ((a.shared || a.computation) && grant.allowReuse !== true)
    )
      stop(a, 'denied')
    if (
      ![
        grant.expires,
        grant.steps,
        a.spentSteps ?? 0,
        a.remaining.steps,
        a.remaining.units,
        a.remaining.tasks,
        a.remaining.deadline,
      ].every((n) => Number.isSafeInteger(n) && n >= 0)
    )
      stop(a, 'held')
    if (now >= a.remaining.deadline || now >= grant.expires) stop(a, 'exhausted')
    // Lower limits apply cumulatively, including work done by a previous reader.
    // Legacy rows have no spent counter. Keep their persisted balance.
    a.remaining.steps = Math.min(a.remaining.steps, Math.max(0, grant.steps - (a.spentSteps ?? 0)))
    const result = await interpret(
      plan,
      {
        async send([call]) {
          return [{ ok: true, value: await dispatch(call) }]
        },
      },
      {
        steps: a.remaining.steps,
        onStep() {
          a.remaining.steps--
          a.spentSteps = (a.spentSteps ?? 0) + 1
        },
      }
    )
    a.state = result.value
  } catch (error) {
    if (error?.message === 'step budget') a.state = 'exhausted'
    else if (error !== pause) throw error
  }
}

const sharedKey = (key) => typeof key === 'string' && /^F[a-f0-9]{64}$/.test(key)
// Persist the reuse requirement independently of the computation link.
// Missing linkage cannot turn a shared judgment into a legacy paid step.
function bound(a) {
  if (a.computation) return a.shared === true && validKey(a.key)
  if (a.shared || a.wait?.computation) return sharedKey(a.key) && !a.wait?.computation
  return !a.judgment || a.judgment.attempt === a.attempt
}

async function hold(tx, a) {
  a.state = 'held'
  delete a.wait
  await checkpoint(tx, a)
  return ref(a)
}

// Earlier checkpoints identify a scheduled wait by its retained instruction label.
export const isOwnerWait = (item) => item.wake.includes('/until#1/')

// The caller checkpoints the returned decision. The owner may evaluate
// independent task keys together, then update the single index in order.
export async function decideWait(tx, a, item, grant, now, interpret, retained) {
  if (
    a.state !== 'waiting' ||
    a.key !== item.key ||
    a.wait?.wake !== item.wake ||
    a.wait.at !== item.at ||
    item.at > now
  )
    return false
  if (!bound(a) || !a.judgment) {
    delete a.wait
    a.state = 'held'
    return true
  }
  const { key, wake, at } = item
  a.wakes.push({ key, wake, at, accepted: now })
  delete a.wait
  if (!retained(a)) a.state = 'missing-reader'
  else await drive(tx, a, grant, now, interpret)
  return true
}

export { checkpoint, drive, retainedBy, digest, validKey, sharedKey, bound, hold, ref }
