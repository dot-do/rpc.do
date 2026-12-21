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
  if (op === 'adopt-reject-add') return [false, scalar + n, op]
  if (op === 'adopt-add') return [true, scalar + n, op]
  if (op === 'add') return [true, scalar + n, op]
  return [false, op === 'throw-input' ? scalar : n, op]
}

export const maxIntrinsicReactionStages = 4
export const isBoundedScalarChain = (stages) => Array.isArray(stages) && stages.length >= 1 &&
  stages.length <= maxIntrinsicReactionStages && Array.from(stages).every((pair) =>
    Array.isArray(pair) && pair.length === 2 && Array.from(pair).every(isScalarReaction))
export const isTwoStageScalarChain = (stages) => isBoundedScalarChain(stages) && stages.length === 2

const isAdoptRecipe = (recipe, allowReject) => Array.isArray(recipe) && recipe.length === 2 &&
  (recipe[0] === 'adopt-add' || (allowReject && recipe[0] === 'adopt-reject-add')) && boundedPromiseInteger(recipe[1])
export const isAdoptingScalarChain = (stages, allowReject = false) => Array.isArray(stages) && stages.length >= 1 &&
  stages.length <= maxIntrinsicReactionStages && Array.from(stages).every((pair) =>
    Array.isArray(pair) && pair.length === 2 && Array.from(pair).every((recipe) => isScalarReaction(recipe) || isAdoptRecipe(recipe, allowReject))) &&
  stages.flat().filter((recipe) => isAdoptRecipe(recipe, allowReject)).length === 1

export const isScalarFinalizer = (recipe) => Array.isArray(recipe) && recipe.length === 2 &&
  ['cleanup', 'throw'].includes(recipe[0]) && boundedPromiseInteger(recipe[1])

export const isTwoSettledScalarInputs = (inputs, allowBothReject = false) => Array.isArray(inputs) && inputs.length === 2 &&
  Array.from(inputs).every((input) => Array.isArray(input) && input.length === 2 &&
    typeof input[0] === 'boolean' && boundedPromiseInteger(input[1])) &&
  (allowBothReject || inputs.filter(([fulfilled]) => !fulfilled).length <= 1)

// Pure internal job transition. The scheduler owns which job runs, its
// parent/owner identity, FIFO placement, stage and binding; this reducer
// supplies only the resulting settled signal and the next kind of work.
export function transitionIntrinsicPromiseJob({ kind, fulfilled, scalar, handlers }) {
  if (!['then', 'adopt', 'forward'].includes(kind) || typeof fulfilled !== 'boolean' ||
      !Number.isSafeInteger(scalar) || scalar < 0) throw Error('Invalid bounded intrinsic reaction job')
  if (kind === 'adopt' || kind === 'forward') {
    if (handlers !== undefined) throw Error('Unexpected handlers on intrinsic adoption job')
    return { next: kind === 'adopt' ? 'forward' : 'downstream', fulfilled, scalar }
  }
  if (!Array.isArray(handlers) || handlers.length !== 2 ||
      !Array.from(handlers).every(h => isScalarReaction(h) || isAdoptRecipe(h, true)))
    throw Error('Invalid bounded intrinsic handlers')
  const [outcome, value, action] = runScalarReaction(fulfilled, scalar, handlers[0], handlers[1])
  if (!Number.isSafeInteger(value) || value < 0) throw Error('Intrinsic reaction scalar overflow')
  return { next: action === 'adopt-add' || action === 'adopt-reject-add' ? 'adopt' : 'downstream',
    fulfilled: outcome, scalar: value, action }
}

// Admission for a closed three-module, two-owner DAG. The exact same
// structural check is applied to source and receiver module records; no
// sender-supplied queue, owner schedule, or host delivery is accepted.
export function intrinsicSiblingTopology(entry, modules, competing = false) {
  if (!Array.isArray(modules) || modules.length !== 3) return false
  const byId = new Map(modules.map(m => [m?.url, m]))
  const root = byId.get(entry)
  if (byId.size !== 3 || !root || !Array.isArray(root.requests) || root.requests.length !== 2 ||
      new Set(root.requests).size !== 2 || root.requests.includes(entry) ||
      !Array.isArray(root.steps) || root.steps.some(([tag]) => tag === 'promise-chain-await')) return false
  const owners = root.requests.map(url => byId.get(url))
  if (!owners.every(m => m && Array.isArray(m.requests) && m.requests.length === 0 && Array.isArray(m.steps))) return false
  const chains = owners.map(m => m.steps.filter(([tag]) => tag === 'promise-chain-await'))
  if (!chains.every(ops => ops.length === 1)) return false
  let rejections = 0
  for (const [[, fulfilled, seed, stages]] of chains) {
    if (typeof fulfilled !== 'boolean' || !boundedPromiseInteger(seed) ||
        !isBoundedScalarChain(stages) && !isAdoptingScalarChain(stages, true)) return false
    let outcome = fulfilled, value = seed
    for (const [yes, no] of stages) [outcome, value] = runScalarReaction(outcome, value, yes, no)
    if (!outcome) rejections++
  }
  // Version 1 retains its ordered single-failure domain. The competing
  // profile explicitly selects the per-module first-failure state machine.
  return competing ? rejections === 2 : rejections <= 1
}
