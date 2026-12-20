import { createHash } from 'node:crypto'
import { runPlan } from '../plan.mjs'
import { program } from './program.mjs'
import { replay } from './evidence.mjs'

const day = 86_400_000
const sleepLimit = 365 * day
const approved = new Set([program(), program('follow-up@2')])
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const retained = (a) =>
  approved.has(a.artifact) && digest(a.artifact) === a.pin && JSON.parse(a.artifact).reader === 'follow-up/1'
const validKey = (k) => typeof k === 'string' && /^R[0-9]{1,12}$/.test(k)
const ref = ({ id, state, rev, due }) => ({ id, state, rev, due })
const pause = Symbol('checkpoint')

function inputOf(request) {
  if (!request || Object.keys(request).sort().join() !== 'id,note,revision') return
  const { id, note, revision } = request
  if (
    typeof id !== 'string' ||
    !/^O[0-9]{1,12}$/.test(id) ||
    typeof note !== 'string' ||
    !note.length ||
    note.length > 4096 ||
    !Number.isSafeInteger(revision) ||
    revision < 1
  )
    return
  return { id, note, revision }
}

// The index is scoped to this small single-writer namespace. No history scan
// or opportunity read is required to recover a missing timer.
async function checkpoint(tx, a) {
  const pending = (await tx.get('Pending', 'index')) ?? { items: [] }
  pending.items = pending.items.filter((item) => item.key !== a.key)
  if (a.wait) pending.items.push(a.wait)
  tx.put('Pending', 'index', pending)
  tx.put('Action', a.key, a)
}

function stop(a, state) {
  a.state = state
  throw pause
}

// Interpret the pinned code only for execution/resumption. Rebuilding locals
// consumes instructions, but a recorded result never consumes a provider call.
async function drive(tx, a, grant, now, interpret) {
  const plan = JSON.parse(a.artifact)
  const dispatch = async ({ op, args: [arg], label, occurrence }) => {
    const step = 'North/' + a.id + '/' + label + '/' + occurrence
    switch (op) {
      case 'request':
        return a.input
      case 'ai.reconnectRequest':
        if (a.judgment) {
          if (step !== a.attempt || arg !== a.input.note) throw Error('Conflicting judgment')
          return a.judgment
        }
        if (a.attempt) throw Error('Unresolved attempt')
        if (a.remaining.units < 1 || !Number.isSafeInteger(grant.units) || grant.units < 1)
          stop(a, 'exhausted')
        a.remaining.units--
        a.attempt = step
        return stop(a, 'reserved')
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
    if (grant?.execute !== true || grant.read !== true || (a.shared && grant.allowReuse !== true))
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

function confirmed(reply, a) {
  if (
    reply?.attempt !== a.attempt ||
    reply.confidence < 0 ||
    reply.confidence > 1 ||
    reply.model !== a.model ||
    reply.cost !== 1 ||
    reply.evidence !== a.input.note ||
    !Number.isFinite(reply.confidence)
  )
    return false
  if (reply.decision === 'dated')
    return (
      typeof reply.day === 'string' &&
      /^\d{4}-\d\d-\d\d$/.test(reply.day) &&
      Number.isFinite(Date.parse(reply.day)) &&
      new Date(reply.day).toISOString().startsWith(reply.day)
    )
  return ['declined', 'uncertain'].includes(reply.decision) && reply.day === undefined
}

const sharedKey = (key) => typeof key === 'string' && /^F[a-f0-9]{64}$/.test(key)
const tree = (plan, host, budget) => runPlan(plan.code, host, budget)

// One authenticated principal and one Verb per endpoint. The credential is
// scoped outside the plan. This experiment admits only approved exact bytes.
export function actions({ store, clock, judge, afterWait, reader = true, receipt, interpret = tree }) {
  async function run(plan, key, find = false) {
    if (!plan || Object.keys(plan).sort().join() !== 'artifact,input') return { state: 'invalid' }
    const { artifact, input: request } = plan
    const input = inputOf(request)
    if (!input || (!find && !validKey(key))) return { state: 'invalid' }
    const admitted = await store.transaction(async (tx) => {
      const grant = await tx.get('Grant', 'sales')
      if (
        grant?.read !== true ||
        grant.execute !== true ||
        !Number.isSafeInteger(grant.expires) ||
        clock.now() >= grant.expires
      )
        return { state: 'denied' }
      let defaults
      if (find) {
        defaults = await tx.get('Defaults', 'sales')
        if (grant.allowReuse !== true || defaults?.reuse !== 'review@1') return { state: 'denied' }
        if (!reader || !approved.has(artifact)) return { state: 'unsupported' }
        if (typeof defaults.model !== 'string' || !defaults.model) return { state: 'held' }
        // This one Function allows exact, immutable buyer-request revisions
        // to share one review in North/sales. Explicit R keys never join.
        key =
          'F' + digest(JSON.stringify(['North/sales', 'review@1', digest(artifact), defaults.model, input]))
      }
      const prev = await tx.get('Action', key)
      if (prev) {
        if (
          JSON.stringify(prev.input) !== JSON.stringify(input) ||
          (artifact !== null && prev.artifact !== artifact)
        )
          return { state: 'conflict' }
        if (
          reader &&
          receipt &&
          ['reserved', 'uncertain'].includes(prev.state) &&
          retained(prev) &&
          Number.isSafeInteger(prev.remaining.deadline) &&
          clock.now() < prev.remaining.deadline
        )
          return { lookup: prev }
        return find ? { ...ref(prev), match: 'found', key } : ref(prev)
      }
      defaults ??= await tx.get('Defaults', 'sales')
      if (!defaults || !Number.isSafeInteger(defaults.next) || !defaults.model) return { state: 'held' }
      const bytes = artifact === null ? defaults.artifact : artifact
      if (!reader || !approved.has(bytes)) return { state: 'unsupported' }
      const { rev } = JSON.parse(bytes)
      const admission = defaults.mode
      if (admission === 'registered') {
        const entry = await tx.get('Program', rev)
        if (entry?.artifact !== bytes) return { state: 'registration-required' }
      } else if (admission !== 'private') return { state: 'held' }
      const a = {
        id: 'A' + defaults.next++,
        key,
        input,
        rev,
        admission,
        pin: digest(bytes),
        artifact: bytes,
        model: defaults.model,
        principal: 'North/sales',
        verb: 'review@1',
        wakes: [],
        remaining: { units: grant.units, tasks: grant.tasks, deadline: grant.expires, steps: grant.steps },
      }
      tx.put('Defaults', 'sales', defaults)
      if (find) {
        a.shared = true
        a.state = 'queued'
        a.wait = { key, at: clock.now(), wake: 'North/' + a.id + '/start' }
        await checkpoint(tx, a)
        return { ...ref(a), match: 'created', key }
      }
      await drive(tx, a, grant, clock.now(), interpret)
      tx.put('Action', key, a)
      return a.state === 'reserved' ? { claim: a } : ref(a)
    })
    if (!admitted.claim && !admitted.lookup) return admitted
    const result = await settle(admitted)
    return find ? { ...result, match: 'found', key } : result
  }

  async function settle(admitted) {
    // Only the winner dispatches, after its reservation commits. A lost reply
    // or worker death leaves the attempt fenced, never a new paid fallback.
    const { attempt, model, key, input } = admitted.claim ?? admitted.lookup
    const dispatch = admitted.claim ? judge : receipt
    let reply
    try {
      reply = await dispatch({ attempt, model, note: input.note })
    } catch {
      /* retain reservation */
    }
    const saved = await store.transaction(async (tx) => {
      const a = await tx.get('Action', key)
      if (a.attempt !== attempt || (a.state !== 'reserved' && !(admitted.lookup && a.state === 'uncertain')))
        return ref(a)
      const valid = confirmed(reply, a)
      // A receipt miss is inconclusive. Another retry may find it later.
      if (admitted.lookup && !valid && !admitted.repair) return ref(a)
      if (!retained(a)) throw Error('Unavailable Program')
      if (valid || admitted.repair) delete a.wait
      if (valid) {
        a.judgment = reply
        a.judgedAt = clock.now()
        await drive(tx, a, await tx.get('Grant', 'sales'), a.judgedAt, interpret)
      } else a.state = 'uncertain'
      await checkpoint(tx, a)
      return ref(a)
    })
    if (saved.state === 'waiting') await afterWait()
    return saved
  }

  async function deliver({ key, wake, at }) {
    if (!reader) return false
    const outcome = await store.transaction(async (tx) => {
      const a = await tx.get('Action', key)
      const now = clock.now()
      if (a?.wait?.wake !== wake || a.wait.at !== at || at > now) return false
      const grant = await tx.get('Grant', 'sales')
      if (a.shared && ['reserved', 'uncertain'].includes(a.state)) {
        // A start can die after paying. The original window retains only
        // a receipt lookup, never permission for another paid dispatch.
        if (
          receipt &&
          retained(a) &&
          grant?.read === true &&
          grant.execute === true &&
          grant.allowReuse === true &&
          Number.isSafeInteger(grant.expires) &&
          now < grant.expires &&
          now < a.remaining.deadline
        )
          return { lookup: a, repair: true }
        a.state = 'uncertain'
        delete a.wait
        await checkpoint(tx, a)
        return true
      }
      if (!['queued', 'waiting'].includes(a.state)) return false
      if (a.state === 'waiting') a.wakes.push({ key, wake, at, accepted: now })
      delete a.wait
      if (!retained(a)) a.state = 'missing-reader'
      else await drive(tx, a, grant, now, interpret)
      if (a.state === 'reserved') a.wait = { key, wake: 'North/' + a.id + '/receipt', at }
      await checkpoint(tx, a)
      return a.state === 'reserved' ? { claim: a } : true
    })
    if (outcome && (outcome.claim || outcome.lookup)) await settle(outcome)
    return Boolean(outcome)
  }

  async function history(key) {
    return store.transaction(async (tx) => {
      const grant = await tx.get('Grant', 'sales')
      if (
        (!validKey(key) && !sharedKey(key)) ||
        (sharedKey(key) && grant?.allowReuse !== true) ||
        grant?.read !== true ||
        !Number.isSafeInteger(grant.expires) ||
        clock.now() >= grant.expires
      )
        return { state: 'denied' }
      const a = await tx.get('Action', key)
      if (!a) return { state: 'absent' }
      if (!reader || !retained(a)) return { state: 'missing-reader' }
      return replay(a, a.input?.id && (await tx.get('Task', 'reconnect/' + a.input.id + '/' + key)))
    })
  }

  return { run, deliver, history, findOrCreate: (plan) => run(plan, undefined, true) }
}
