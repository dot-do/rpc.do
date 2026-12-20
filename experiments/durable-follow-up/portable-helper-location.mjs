import { completion } from './portable-completion.mjs'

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
const countBits = (mask) => (mask & 1) + ((mask >> 1) & 1)
const scalar = (x) => x === null || typeof x === 'boolean' ||
  Number.isSafeInteger(x) && x >= 0 && x <= 999999 && !Object.is(x, -0)

export function helperCallShape(row, functionPort, body, need) {
  need(Array.isArray(body))
  if (row.length === 1) return { arity: 0, mask: 0, count: 0 }
  const [, arity, supplied] = row
  need(functionPort && (arity === 1 || arity === 2))
  const full = (1 << arity) - 1
  need(row.length === 2 || row.length === 3 && Number.isInteger(supplied) && supplied >= 0 && supplied < full)
  const mask = row.length === 2 ? full : supplied
  const { defaults } = helperDefaultPrefix(body, arity, need)
  need((mask | defaults) === full)
  return { arity, mask, count: countBits(mask) }
}

export function helperDefaultPrefix(body, arity, need) {
  let pc = 0
  let defaults = 0
  let last = -1
  while (body[pc]?.[0] === 'defaultHelperParam') {
    const [, index, kind, value] = body[pc]
    need(body[pc].length === 4 && Number.isInteger(index) && index > last && index < arity &&
      ((kind === 'value' || kind === 'throw') && scalar(value) || kind === 'capture' && value === null ||
        kind === 'parameter' && Number.isInteger(value) && value >= 0 && value < arity))
    defaults |= 1 << index
    last = index
    pc++
  }
  return { pc, defaults }
}

export function bindHelperParameters(stack, row, body, capture, need) {
  const { arity, mask, count } = helperCallShape(row, true, body, need)
  const { pc } = helperDefaultPrefix(body, arity, need)
  const supplied = stack.splice(stack.length - count, count)
  const parameters = []
  let nextDefault = 0
  let nextSupplied = 0
  for (let i = 0; i < arity; i++) {
    const fallback = nextDefault < pc && body[nextDefault][1] === i ? body[nextDefault++] : null
    if (mask & (1 << i)) { parameters.push(supplied[nextSupplied++]); continue }
    need(fallback)
    const [, , kind, value] = fallback
    if (kind === 'throw') return { error: completion('throw', value) }
    if (kind === 'parameter' && value >= parameters.length)
      return { error: { ...completion('throw', null), error: 'ReferenceError' } }
    parameters.push(kind === 'parameter' ? parameters[value] : kind === 'capture' ? capture : value)
  }
  return { parameters, pc }
}
