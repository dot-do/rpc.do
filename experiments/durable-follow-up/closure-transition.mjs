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
  let nodes = 0, conditional = false
  const reads = new Set()
  function walk(node, depth) {
    if (depth > 4 || ++nodes > 15 || !Array.isArray(node)) return null
    if (node.length === 2 && node[0] === 'number') return closureNumber(node[1]) ? 'number' : null
    if (node.length === 2 && node[0] === 'read' && (node[1] === 'argument' || node[1] === 'reply')) {
      reads.add(node[1])
      return 'number'
    }
    if (node.length === 3 && (node[0] === 'add' || node[0] === 'less')) {
      const left = walk(node[1], depth + 1), right = walk(node[2], depth + 1)
      return left === 'number' && right === 'number' ? (node[0] === 'less' ? 'boolean' : 'number') : null
    }
    if (node.length === 4 && node[0] === 'choose') {
      conditional = true
      const test = walk(node[1], depth + 1), yes = walk(node[2], depth + 1), no = walk(node[3], depth + 1)
      return test === 'boolean' && yes === 'number' && no === 'number' ? 'number' : null
    }
    return null
  }
  return walk(value[3], 0) === 'number' && reads.size === 2 ?
    { tree: value[3], argument: true, reply: true, ...(conditional ? { conditional: true } : {}) } : null
}
export const isClosureDelta = (value) => normalizeClosureDelta(value) !== null

export function stepClosureAddition(delta, captured, argument, completion, reply) {
  const model = normalizeClosureDelta(delta)
  if (!model || !Number.isSafeInteger(captured) ||
      (model.argument ? !closureNumber(argument) : argument !== undefined) ||
      !['fulfill', 'reject'].includes(completion) ||
      (completion === 'fulfill' && model.reply ? !closureNumber(reply) : reply !== undefined)) throw Error('Invalid closure transition input')
  if (completion === 'reject') return { kind: 'reject' }
  const reads = []
  function evaluate([op, left, right, alternate]) {
    if (op === 'number') return left
    if (op === 'read') {
      if (model.conditional) reads.push(left)
      return left === 'argument' ? argument : reply
    }
    if (op === 'choose') return evaluate(evaluate(left) ? right : alternate)
    if (op === 'less') return evaluate(left) < evaluate(right)
    // Left is evaluated before right, without flattening the source grouping.
    const value = evaluate(left) + evaluate(right)
    if (!Number.isSafeInteger(value)) throw Error('Invalid modeled scalar addition')
    return value
  }
  const value = captured + evaluate(model.tree)
  if (!Number.isSafeInteger(value)) throw Error('Invalid modeled scalar update')
  return { kind: 'return', value, write: { before: captured, after: value }, ...(model.conditional ? { reads } : {}) }
}
