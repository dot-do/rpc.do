import { applyEagerOperator } from './portable-operators.mjs'

const integer = (value) => Number.isSafeInteger(value) && Math.abs(value) <= 1_000_000 && !Object.is(value, -0)
export const isSettledAwait = (op) => op === 'awaitSettled' || op === 'awaitThenSettled'

export function admitSettledAwait(row, need) {
  const [op, kind, callback] = row
  need(kind === 'resolve' || kind === 'reject')
  if (op === 'awaitSettled') need(row.length === 2)
  else need(row.length === 3 && callback && Object.keys(callback).sort().join() === 'literal,op' &&
    callback.op === '+' && integer(callback.literal) && callback.literal >= 0 && callback.literal <= 999999)
}

export function makeAwaitReaction([op, kind, callback], pc, value, need) {
  need(value === null || typeof value === 'boolean' || integer(value))
  const settled = { kind, value }
  return op === 'awaitThenSettled' ? { kind: 'then', pc, settled, callback: { ...callback } } :
    { kind: 'resume-await', pc, settled }
}

export function runThenReaction({ pc, settled, callback }, need) {
  // A fulfillment-only handler does not run when the input was rejected.
  if (settled.kind === 'reject') return { kind: 'resume-await', pc, settled }
  need(integer(settled.value))
  const value = applyEagerOperator(callback.op, settled.value, callback.literal, need)
  need(integer(value))
  return { kind: 'resume-await', pc, settled: { kind: 'resolve', value } }
}
