import {
  checkpoint,
  drive,
  retainedBy,
  validKey,
  sharedKey,
  digest,
  bound,
  hold,
  ref,
  decideWait,
} from './execution.mjs'
import { join } from './find-computation.mjs'
import { runPlan } from '../plan.mjs'
import { program } from './program.mjs'
import { replay } from './evidence.mjs'
import { confirmed, intent, identity, label, matches, providerAttempt } from './computation.mjs'

const approved = new Set([program(), program('follow-up@2')])
const retained = retainedBy(approved)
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

const tree = (plan, host, budget) => runPlan(plan.code, host, budget)

// One authenticated principal and one Verb per endpoint. The credential is
// scoped outside the plan. This experiment admits only approved exact bytes.
export function actions({ store, clock, judge, afterWait, reader = true, receipt, interpret = tree }) {
  async function run(plan, key, find = false, transaction = store.transaction) {
    if (!plan) return { state: 'invalid' }
    const { artifact, input: request, computation } = plan
    const fields = Object.keys(plan).sort().join()
    if (fields !== 'artifact,input') {
      if (find || fields !== 'artifact,computation,input' || !intent(computation)) return { state: 'invalid' }
      if (!receipt) return { state: 'unsupported' }
    }
    const input = inputOf(request)
    if (!input || (!find && !validKey(key))) return { state: 'invalid' }
    const admit = async (tx, preview = false) => {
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
      if ((computation || prev?.shared || prev?.computation) && grant.allowReuse !== true)
        return { state: 'denied' }
      if (prev) {
        if (preview) return
        if (!bound(prev)) return { state: 'held' }
        if (
          prev.computation?.policy !== computation?.policy ||
          prev.computation?.variant !== computation?.variant ||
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
          return prev.computation ? resume(tx, prev, grant) : { lookup: prev }
        return find ? { ...ref(prev), match: 'found', key } : ref(prev)
      }
      defaults ??= await tx.get('Defaults', 'sales')
      if (
        !defaults ||
        !Number.isSafeInteger(defaults.next) ||
        typeof defaults.model !== 'string' ||
        !defaults.model
      )
        return { state: 'held' }
      if (computation && (defaults.computation !== computation.policy || !label(defaults.freshness)))
        return { state: 'denied' }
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
        ...(computation && { shared: true, computation: { ...computation, freshness: defaults.freshness } }),
        wakes: [],
        remaining: { units: grant.units, tasks: grant.tasks, deadline: grant.expires, steps: grant.steps },
      }
      if (preview) return a.computation ? { prefetch: identity(a) } : undefined
      tx.put('Defaults', 'sales', defaults)
      if (find) {
        a.shared = true
        a.state = 'queued'
        a.wait = { key, at: clock.now(), wake: 'North/' + a.id + '/start' }
        await checkpoint(tx, a)
        return { ...ref(a), match: 'created', key }
      }
      await drive(tx, a, grant, clock.now(), interpret, join)
      if (a.computation) {
        if (a.wait) await checkpoint(tx, a)
        else tx.put('Action', key, a)
        if (a.state !== 'reserved') return ref(a)
        if (a.computation.payer !== a.id) return a.wait.at <= clock.now() ? { lookup: a } : { join: a }
      } else tx.put('Action', key, a)
      return a.state === 'reserved' ? { claim: a } : ref(a)
    }
    const admitted = await transaction(admit, { key })
    if (admitted.join && !transaction.paid?.has(admitted.join.computation.id)) {
      admitted.arrive?.()
      return ref(admitted.join)
    }
    if (!admitted.claim && !admitted.lookup && !admitted.join) return admitted
    const result = await settle(admitted, transaction)
    return find ? { ...result, match: 'found', key } : result
  }

  // Use a retained result first, including when a different Action already
  // recovered the bill. Only an outstanding attempt needs provider lookup.
  async function resume(tx, a, grant, repair = false) {
    const record = await tx.get('Computation', a.computation.id)
    if (!matches(a, record)) return hold(tx, a)
    if (record.state === 'confirmed') return finish(tx, a, grant, record.judgment)
    if (clock.now() < record.checkAt) return ref(a)
    return { lookup: a, repair }
  }

  async function finish(tx, a, grant, reply) {
    delete a.wait
    a.judgment = reply
    a.judgedAt = clock.now()
    await drive(tx, a, grant, a.judgedAt, interpret)
    await checkpoint(tx, a)
    return ref(a)
  }

  async function settle(admitted, transaction) {
    // Only the winner dispatches, after its reservation commits. A lost reply
    // or worker death leaves the attempt fenced, never a new paid fallback.
    const source = admitted.claim ?? admitted.lookup ?? admitted.join
    const { attempt, model, key, input } = source
    const id = source.computation?.id
    const calls = id && (admitted.lookup ? transaction.receipts : transaction.paid)
    const dispatch = admitted.claim ? judge : receipt
    let reply
    try {
      let call = calls?.get(id)
      if (!call && !admitted.join) {
        call = dispatch({ attempt: providerAttempt(source), model, note: input.note })
        calls?.set(id, call)
      }
      reply = await call
    } catch {
      /* retain reservation */
    }
    await admitted.arrive?.()
    const commit = transaction.confirm ?? store.transaction
    const save = async (tx) => {
      const a = await tx.get('Action', key)
      if (!bound(a)) return hold(tx, a)
      const valid = confirmed(reply, a)
      if (
        a.attempt !== attempt ||
        (a.state !== 'reserved' &&
          !(a.state === 'uncertain' && (admitted.lookup || (a.computation && valid))))
      )
        return ref(a)
      if (!retained(a)) throw Error('Unavailable Program')
      if (a.computation) {
        const record = await tx.get('Computation', a.computation.id)
        if (!matches(a, record)) return hold(tx, a)
        if (record.state === 'confirmed')
          return finish(tx, a, await tx.get('Grant', 'sales'), record.judgment)
        if (valid) {
          tx.put('Computation', record.id, { ...record, state: 'confirmed', judgment: reply })
        }
      }
      // A receipt miss is inconclusive. Another retry may find it later.
      if (admitted.lookup && !valid && !admitted.repair) return ref(a)
      if (valid) return finish(tx, a, await tx.get('Grant', 'sales'), reply)
      if (admitted.repair) {
        if (source.wait?.wake !== a.wait?.wake || source.wait?.at !== a.wait?.at) return ref(a)
        // A slow original response can race a negative receipt lookup.
        // Allow one delayed recheck, then require explicit reconciliation.
        if (a.computation && a.wait && !a.rechecked && clock.now() + 60_000 < a.remaining.deadline) {
          a.rechecked = true
          a.wait = { ...a.wait, at: clock.now() + 60_000, wake: a.wait.wake + '/again' }
        } else delete a.wait
      }
      a.state = 'uncertain'
      await checkpoint(tx, a)
      return ref(a)
    }
    const saved = await commit(save, { key, computation: id })
    if (saved.state === 'waiting') await afterWait()
    return saved
  }

  async function deliver({ key, wake, at }, transaction = store.transaction) {
    if (!reader) return false
    const consume = async (tx) => {
      const a = await tx.get('Action', key)
      const now = clock.now()
      if (a?.wait?.wake !== wake || a.wait.at !== at || at > now) return false
      const grant = await tx.get('Grant', 'sales')
      if (!bound(a)) return hold(tx, a)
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
          return a.computation ? resume(tx, a, grant, true) : { lookup: a, repair: true }
        a.state = 'uncertain'
        delete a.wait
        await checkpoint(tx, a)
        return true
      }
      if (a.state === 'waiting') {
        const applied = await decideWait(tx, a, { key, wake, at }, grant, now, interpret, retained)
        if (applied) await checkpoint(tx, a)
        return applied
      }
      if (a.state !== 'queued') return false
      delete a.wait
      if (!retained(a)) a.state = 'missing-reader'
      else await drive(tx, a, grant, now, interpret, join)
      if (a.state === 'reserved') a.wait = { key, wake: 'North/' + a.id + '/receipt', at }
      await checkpoint(tx, a)
      return a.state === 'reserved' ? { claim: a } : true
    }
    const outcome = await transaction(consume, { key })
    if (outcome && (outcome.claim || outcome.lookup)) await settle(outcome, transaction)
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
      if ((a.shared || a.computation) && grant.allowReuse !== true) return { state: 'denied' }
      if (!bound(a)) return { state: 'inconclusive' }
      if (!reader || !retained(a)) return { state: 'missing-reader' }
      const computation = a.computation?.id && (await tx.get('Computation', a.computation.id))
      return replay(a, a.input?.id && (await tx.get('Task', 'reconnect/' + a.input.id + '/' + key)), {
        computation,
      })
    })
  }

  return { run, deliver, history, findOrCreate: (plan) => run(plan, undefined, true) }
}
