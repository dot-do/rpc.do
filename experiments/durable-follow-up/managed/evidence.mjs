import { matches, providerAttempt } from './computation.mjs'

// Historical follow-up evidence only. The caller authenticates the reader and
// approves the retained artifact bytes. Never dispatch the Program during replay.
const missing = (...values) => values.some((value) => value == null)
const named = (value) => typeof value === 'string' && value.length > 0

export function replay(action, task, { reader = true, computation } = {}) {
  const result = (state) => ({ state, id: action?.id, rev: action?.rev })
  const incomplete = result('inconclusive')
  const conflict = result('contradiction')
  const unavailable = result('missing-reader')
  if (!reader || action?.state === 'missing-reader') return unavailable
  if (!action || ['denied', 'held', 'exhausted', 'uncertain', 'reserved'].includes(action.state))
    return incomplete
  const { id, key, rev, artifact, input, model, attempt, state } = action
  const { judgment: j, judgedAt, wakes, due, observation: o, receipt } = action
  if (missing(id, key, rev, artifact, state, input?.id, input?.revision, input?.note, model, attempt))
    return incomplete
  if (missing(judgedAt, j?.attempt, j?.model, j?.cost, j?.confidence, j?.evidence, j?.decision))
    return incomplete
  if (!Number.isSafeInteger(judgedAt)) return conflict

  let plan
  try {
    plan = JSON.parse(artifact)
  } catch {
    return conflict
  }
  if (missing(plan?.rev, plan?.reader, plan?.format)) return incomplete
  if (plan.rev !== rev) return conflict
  if (
    plan.reader !== 'follow-up/1' ||
    plan.format !== 'program/1' ||
    !['follow-up@1', 'follow-up@2'].includes(rev)
  )
    return unavailable
  if (![id, key, model, input.id, input.note].every(named)) return conflict
  if (!Number.isSafeInteger(input.revision) || input.revision < 1) return conflict
  if (action.computation) {
    if (!computation) return incomplete
    if (!matches(action, computation)) return conflict
  }
  if (
    attempt !== 'North/' + id + '/ai.reconnectRequest#1/1' ||
    j.attempt !== providerAttempt(action) ||
    j.model !== model
  )
    return conflict
  if (
    j.cost !== 1 ||
    !Number.isFinite(j.confidence) ||
    j.confidence < 0 ||
    j.confidence > 1 ||
    j.evidence !== input.note
  )
    return conflict

  const withoutTask = (expected) =>
    state === expected && receipt == null && task == null && action.effect == null
      ? result(expected)
      : conflict
  if (j.decision !== 'dated') {
    if (j.day != null || due != null || action.wait != null || o != null) return conflict
    if (wakes != null && (!Array.isArray(wakes) || wakes.length)) return conflict
    if (j.decision === 'declined') return withoutTask('closed')
    if (j.decision === 'uncertain') return withoutTask(rev === 'follow-up@1' ? 'review' : 'manual')
    return conflict
  }
  if (missing(j.day, due, wakes)) return incomplete
  if (!Array.isArray(wakes) || !named(j.day) || !Number.isSafeInteger(due)) return conflict
  if (due !== Date.parse(j.day + 'T09:00:00Z') || new Date(due).toISOString().slice(0, 10) !== j.day)
    return conflict

  // The first sleep starts at judgment. An already-due request skips it.
  // A late delivery can reach the deadline even if its timer was shorter.
  let last = judgedAt
  function checkTimer(w) {
    if (missing(w?.key, w?.wake, w?.at)) return incomplete
    if (!Number.isSafeInteger(w.at) || w.at > due || w.at <= 0) return conflict
    if (w.key !== key || w.wake !== 'North/' + id + '/until#1/1/' + w.at) return conflict
    if (last >= due || w.at !== Math.min(due, last + 365 * 86_400_000)) return conflict
  }
  for (const w of wakes) {
    const error = checkTimer(w)
    if (error) return error
    if (missing(w.accepted)) return incomplete
    if (!Number.isSafeInteger(w.accepted) || w.accepted < w.at) return conflict
    last = w.accepted
  }
  if (last < due) {
    if (state !== 'waiting') return incomplete
    if (o != null) return conflict
    return checkTimer(action.wait) ?? withoutTask('waiting')
  }
  if (state === 'waiting' || action.wait != null) return conflict
  if (missing(o?.id, o?.revision, o?.closed, o?.contactAllowed, o?.owner)) return incomplete
  if (o.id !== input.id || !Number.isSafeInteger(o.revision) || !named(o.owner)) return conflict
  if (typeof o.closed !== 'boolean' || typeof o.contactAllowed !== 'boolean') return conflict
  if (o.closed || !o.contactAllowed) return withoutTask('suppressed')
  if (state !== 'task') return conflict
  if (
    missing(receipt, action.effect, task?.id, task?.action, task?.opportunity, task?.assignee, task?.evidence)
  )
    return incomplete
  if (
    action.effect !== 'North/' + id + '/tasks.findOrCreate#1/1' ||
    receipt !== 'reconnect/' + input.id + '/' + key
  )
    return conflict
  if (task.id !== receipt || task.action !== id || task.opportunity !== input.id) return conflict
  return task.assignee === o.owner && task.evidence === j.evidence ? result('task') : conflict
}
