// Scalar expression IR used inside linked closure frames. Admission and
// evaluation are data-only; the runner alone can commit a capture write.
export const closureArgumentName = (value) => typeof value === 'string' &&
  /^[a-z][a-z0-9]{0,23}$/.test(value) && !['pause', 'observe', 'eval', 'arguments'].includes(value)
export const closureNumber = (value) => Number.isInteger(value) && value >= 0 && value <= 9999

export function normalizeClosureDelta(value) {
  if (closureNumber(value)) return { tree: ['number', value], argument: false, reply: false }
  if (!Array.isArray(value) || !closureArgumentName(value[1])) return null
  if (value.length === 2 && value[0] === 'argument') return { tree: ['read', 'argument'], argument: true, reply: false }
  if (!closureArgumentName(value[2]) || value[1] === value[2]) return null
  if (value.length === 3 && value[0] === 'argument-reply') {
    return { tree: ['add', ['read', 'argument'], ['read', 'reply']], argument: true, reply: true }
  }
  if (value.length !== 4 || value[0] !== 'numeric-expression') return null
  let nodes = 0
  const reads = new Set()
  function walk(node, depth) {
    if (depth > 4 || ++nodes > 15 || !Array.isArray(node)) return false
    if (node.length === 2 && node[0] === 'number') return closureNumber(node[1])
    if (node.length === 2 && node[0] === 'read' && (node[1] === 'argument' || node[1] === 'reply')) {
      reads.add(node[1])
      return true
    }
    return node.length === 3 && node[0] === 'add' && walk(node[1], depth + 1) && walk(node[2], depth + 1)
  }
  return walk(value[3], 0) && reads.size === 2 ? { tree: value[3], argument: true, reply: true } : null
}
export const isClosureDelta = (value) => normalizeClosureDelta(value) !== null

export function stepClosureAddition(delta, captured, argument, completion, reply) {
  const model = normalizeClosureDelta(delta)
  if (!model || !Number.isSafeInteger(captured) ||
      (model.argument ? !closureNumber(argument) : argument !== undefined) ||
      !['fulfill', 'reject'].includes(completion) ||
      (completion === 'fulfill' && model.reply ? !closureNumber(reply) : reply !== undefined)) throw Error('Invalid closure transition input')
  if (completion === 'reject') return { kind: 'reject' }
  function evaluate([op, left, right]) {
    if (op === 'number') return left
    if (op === 'read') return left === 'argument' ? argument : reply
    // Left is evaluated before right, without flattening the source grouping.
    const value = evaluate(left) + evaluate(right)
    if (!Number.isSafeInteger(value)) throw Error('Invalid modeled scalar addition')
    return value
  }
  const value = captured + evaluate(model.tree)
  if (!Number.isSafeInteger(value)) throw Error('Invalid modeled scalar update')
  return { kind: 'return', value, write: { before: captured, after: value } }
}
