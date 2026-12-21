export const boundedPromiseInteger = (n) => Number.isInteger(n) && n >= 0 && n <= 9999

// A transportable recipe, not a callable reference.
export function isScalarReaction(handler) {
  if (handler === null) return true
  return Array.isArray(handler) && (handler[0] === 'throw-input' ? handler.length === 1 :
    handler.length === 2 && ['add', 'throw'].includes(handler[0]) && boundedPromiseInteger(handler[1]))
}

export function runScalarReaction(fulfilled, scalar, onFulfilled, onRejected) {
  const selected = fulfilled ? onFulfilled : onRejected
  if (selected === null) return [fulfilled, scalar, 'pass']
  const [op, n] = selected
  if (op === 'add') return [true, scalar + n, op]
  return [false, op === 'throw-input' ? scalar : n, op]
}

export const maxIntrinsicReactionStages = 4
export const isBoundedScalarChain = (stages) => Array.isArray(stages) && stages.length >= 1 &&
  stages.length <= maxIntrinsicReactionStages && Array.from(stages).every((pair) =>
    Array.isArray(pair) && pair.length === 2 && Array.from(pair).every(isScalarReaction))
export const isTwoStageScalarChain = (stages) => isBoundedScalarChain(stages) && stages.length === 2
