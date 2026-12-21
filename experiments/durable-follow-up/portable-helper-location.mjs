import { completion } from './portable-completion.mjs'
import { applyEagerOperator, isEagerOperator } from './portable-operators.mjs'

// One statically linked helper body; each admitted caller site gets a
// disjoint instruction range. Existing first-site step IDs are unchanged.
export function helperOffset(plan, phase, pc) {
  const bodySize = plan.instructions.length
  const cleanupSize = plan.cleanup?.length ?? 0
  const helperSize = plan.helper?.length ?? 0
  const handlerSize = plan.handler?.length ?? 0
  const first = bodySize + cleanupSize
  const sections = [['body', plan.instructions], ['cleanup', plan.cleanup], ['handler', plan.handler]]
  let ordinal = 0
  for (const [section, rows] of sections) {
    for (const [index, [op]] of (rows ?? []).entries()) {
      if (op !== 'callHelper') continue
      if (section === phase && index === pc) {
        return ordinal === 0 ? first : first + handlerSize + ordinal * helperSize
      }
      ordinal++
    }
  }
  throw new Error('Unrecognized helper call site')
}


// Missing arguments are represented by unset bits, never by JSON null.
// The helper's default prefix is inert until argument evaluation has finished.
const countBits = (mask) => (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1)
const scalar = (x) => x === null || typeof x === 'boolean' ||
  Number.isSafeInteger(x) && x >= 0 && x <= 999999 && !Object.is(x, -0)

export const helperRestLimit = 3
const restUndefinedKind = 'portable-rest-undefined'
const restReads = new Set(['getRestLength', 'getRestIndex', 'checkRestMissing', 'checkRestPresent'])
export const isRestRead = (op) => restReads.has(op)

export function helperCallShape(row, functionPort, body, need) {
  need(Array.isArray(body))
  const rest = body[0]?.[0] === 'helperRest'
  if (row.length === 1) {
    need(!rest)
    return { arity: 0, mask: 0, count: 0, restCount: null, undefinedMask: 0 }
  }
  const [, arity, supplied, restCount] = row
  need(functionPort && Number.isInteger(arity) && arity <= 2 && arity >= (rest ? 0 : 1))
  const full = (1 << arity) - 1
  let undefinedMask = 0
  if (rest) {
    need(Number.isInteger(restCount) && restCount >= 0 && restCount <= helperRestLimit)
    need(row.length === 4 || row.length === 5)
    if (row.length === 5) {
      undefinedMask = row[4]
      need(Number.isInteger(undefinedMask) && undefinedMask > 0 && undefinedMask < (1 << restCount))
    }
  } else need(row.length === 2 || row.length === 3 && supplied < full)
  const mask = row.length === 2 ? full : supplied
  need(Number.isInteger(mask) && mask >= 0 && mask <= full)
  const { pc, defaults } = helperDefaultPrefix(body, arity, need)
  need((mask | defaults) === full)
  if (rest) for (const entry of body.slice(pc)) {
    if (entry?.[0] === 'getRestIndex') need(Number.isInteger(entry[1]) && entry[1] >= 0 &&
      entry[1] < restCount && !(undefinedMask & (1 << entry[1])))
  }
  return { arity, mask, count: countBits(mask) + (rest ? restCount - countBits(undefinedMask) : 0),
    restCount: rest ? restCount : null, undefinedMask }
}

export function admitRestRead(row, helper, body, need) {
  need(helper && body[0]?.[0] === 'helperRest')
  if (row[0] === 'getRestLength') need(row.length === 1)
  else need(row.length === 2 && Number.isInteger(row[1]) && row[1] >= 0 && row[1] < helperRestLimit)
}

export function readRest([op, index], rest) {
  if (op === 'getRestLength') return rest.length
  if (op === 'checkRestPresent') return index < rest.length
  if (op === 'checkRestMissing') return index >= rest.length || rest[index]?.kind === restUndefinedKind
  return rest[index]
}

const defaultOperators = new Set(['+', '-', '*', '%', '<', '==='])
export const isHelperDefaultOperator = (op) => defaultOperators.has(op) && isEagerOperator(op)

function validateDefaultExpression(node, arity, need) {
  let fuel = 24
  function visit(term, depth) {
    need(--fuel >= 0 && depth <= 6 && Array.isArray(term))
    const [op, arg, left, right] = term
    if (op === 'value') need(term.length === 2 && scalar(arg))
    else if (op === 'capture') need(term.length === 1)
    else if (op === 'parameter') need(term.length === 2 && Number.isInteger(arg) && arg >= 0 && arg < arity)
    else if (op === 'eager' || op === 'choose') {
      need(term.length === 4)
      if (op === 'choose') visit(arg, depth + 1)
      else need(isHelperDefaultOperator(arg))
      visit(left, depth + 1)
      visit(right, depth + 1)
    } else need(false)
  }
  visit(node, 0)
}

const tdz = () => ({ error: { ...completion('throw', null), error: 'ReferenceError' } })
function readDefaultParameter(parameters, index) {
  return index < parameters.length ? { value: parameters[index] } : tdz()
}

export function evaluateDefaultExpression([op, arg, left, right], parameters, capture, need) {
  if (op === 'value') return { value: arg }
  if (op === 'capture') return { value: capture }
  if (op === 'parameter') return readDefaultParameter(parameters, arg)
  const evaluate = (operand) => evaluateDefaultExpression(operand, parameters, capture, need)
  if (op === 'choose') {
    const condition = evaluate(arg)
    return condition.error ? condition : evaluate(condition.value ? left : right)
  }
  const lhs = evaluate(left)
  if (lhs.error) return lhs
  const rhs = evaluate(right)
  if (rhs.error) return rhs
  const value = applyEagerOperator(arg, lhs.value, rhs.value, need)
  // Remain in the common, JSON-safe numeric subset of both stack engines.
  need(typeof value === 'boolean' ||
    Number.isSafeInteger(value) && Math.abs(value) <= 1_000_000 && !Object.is(value, -0))
  return { value }
}

export function helperDefaultPrefix(body, arity, need) {
  let pc = 0
  if (body[0]?.[0] === 'helperRest') {
    need(body[0].length === 2 && body[0][1] === arity)
    pc++
  }
  let defaults = 0
  let last = -1
  while (body[pc]?.[0] === 'defaultHelperParam') {
    const [, index, kind, value] = body[pc]
    need(body[pc].length === 4 && Number.isInteger(index) && index > last && index < arity &&
      ((kind === 'value' || kind === 'throw') && scalar(value) || kind === 'capture' && value === null ||
        kind === 'parameter' && Number.isInteger(value) && value >= 0 && value < arity || kind === 'expression'))
    if (kind === 'expression') validateDefaultExpression(value, arity, need)
    defaults |= 1 << index
    last = index
    pc++
  }
  return { pc, defaults }
}

export function bindHelperParameters(stack, row, body, capture, need) {
  const { arity, mask, count, restCount, undefinedMask } = helperCallShape(row, true, body, need)
  const { pc } = helperDefaultPrefix(body, arity, need)
  const supplied = stack.splice(stack.length - count, count)
  const parameters = []
  let nextDefault = restCount === null ? 0 : 1
  let nextSupplied = 0
  for (let i = 0; i < arity; i++) {
    const fallback = nextDefault < pc && body[nextDefault][1] === i ? body[nextDefault++] : null
    if (mask & (1 << i)) { parameters.push(supplied[nextSupplied++]); continue }
    need(fallback)
    const [, , kind, value] = fallback
    if (kind === 'throw') return { error: completion('throw', value) }
    const result = kind === 'expression' ? evaluateDefaultExpression(value, parameters, capture, need) :
      kind === 'parameter' ? readDefaultParameter(parameters, value) : { value: kind === 'capture' ? capture : value }
    if (result.error) return result
    parameters.push(result.value)
  }
  const rest = restCount === null ? null : Array.from({ length: restCount }, (_, index) =>
    undefinedMask & (1 << index) ? { kind: restUndefinedKind } : supplied[nextSupplied++])
  return { parameters, pc, rest }
}
