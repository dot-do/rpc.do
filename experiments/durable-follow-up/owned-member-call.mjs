import { returnCompletion, throwCompletion } from './language-completion.mjs'

export const ownedExpressionValue = value => ({ kind: 'normal', value })
export const ownedMemberError = (reason, origin) => throwCompletion({ error: 'TypeError', reason, origin })

// One reduction for both literal and richer operand readers. It is passed
// only trusted interpreter operations over the admitted private heap.
// Nothing in the returned completion grants receipt/host authority.
export function reduceOwnedMemberCall({ reference, argument, isCallable, invoke }, operands) {
  const saved = reference()
  if (saved.kind === 'throw') return saved
  const { receiver, target } = saved.value
  const values = []
  for (const operand of operands) {
    const completion = argument(operand)
    if (completion.kind === 'throw') return completion
    values.push(completion.value)
  }
  if (!isCallable(target)) return ownedMemberError('Owned member is not callable', 'IsCallable')
  return returnCompletion(invoke(target, values, receiver))
}

// Compound update uses the same Reference snapshot and abrupt completion
// discipline. Get and Set use the receiver captured before RHS evaluation.
export function reduceOwnedMemberUpdate({ reference, get, rhs, apply, set }) {
  const saved = reference()
  if (saved.kind === 'throw') return saved
  const left = get(saved.value)
  if (left.kind === 'throw') return left
  const right = rhs()
  if (right.kind === 'throw') return right
  const updated = apply(left.value, right.value)
  if (updated.kind === 'throw') return updated
  const write = set(saved.value, updated.value)
  if (write.kind === 'throw') return write
  return returnCompletion(updated.value)
}
