import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { findComputation } from './find-computation.mjs'

// The operator permits reuse for one Function revision in one owner. The
// freshness epoch is supplied by the operator and pinned on first admission.
export const policy = 'reconnect@1'
export const label = (value) => typeof value === 'string' && /^[a-z0-9][a-z0-9._-]{0,63}$/.test(value)
export const intent = (c) =>
  c?.policy === policy && label(c.variant) && Object.keys(c).sort().join() === 'policy,variant'

function identity(a) {
  const { policy, variant, freshness } = a.computation
  const { id, revision, note } = a.input
  const key = [a.principal, a.verb, policy, a.pin, a.model, id, revision, note, freshness, variant]
  return createHash('sha256').update(JSON.stringify(key)).digest('hex')
}

export const providerAttempt = (a) =>
  a.computation ? 'North/' + a.computation.payer + '/ai.reconnectRequest#1/1' : a.attempt

export function confirmed(reply, a) {
  if (
    reply?.attempt !== providerAttempt(a) ||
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

export function matches(a, record) {
  const c = a.computation
  return (
    c?.policy === policy &&
    label(c.variant) &&
    label(c.freshness) &&
    a.principal === 'North/sales' &&
    a.verb === 'review@1' &&
    a.attempt === 'North/' + a.id + '/ai.reconnectRequest#1/1' &&
    c.id === identity(a) &&
    record?.id === c.id &&
    /^A[0-9]+$/.test(c.payer) &&
    c.payer === record.payer &&
    c.units === (c.payer === a.id ? 1 : 0) &&
    record.attempt === providerAttempt(a) &&
    (record.state === 'confirmed'
      ? confirmed(record.judgment, a) && (!a.judgment || isDeepStrictEqual(a.judgment, record.judgment))
      : record.state === 'reserved' &&
        !a.judgment &&
        !record.judgment &&
        Number.isSafeInteger(record.checkAt))
  )
}

export async function join(tx, a, step, now, reserve) {
  const c = a.computation
  c.id = identity(a)
  const { created, record } = await findComputation(tx, c.id, () => {
    reserve()
    return { id: c.id, state: 'reserved', payer: a.id, attempt: step, checkAt: now + 60_000 }
  })
  c.payer = record.payer
  c.units = created ? 1 : 0
  a.attempt = step
  if (!matches(a, record)) throw Error('Conflicting computation')
  if (record.state === 'confirmed') {
    a.judgedAt = now
    a.judgment = record.judgment
    return a.judgment
  }
  // Each Action owns a durable continuation. Only the minting Action may
  // dispatch. A concurrent join needn't poll a provider that's still busy.
  a.wait = { key: a.key, wake: 'North/' + a.id + '/receipt', at: record.checkAt }
}
