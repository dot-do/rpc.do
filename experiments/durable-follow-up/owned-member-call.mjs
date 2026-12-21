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
