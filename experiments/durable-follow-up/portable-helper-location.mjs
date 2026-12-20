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


// Zero-arity legacy rows omit the argument count. In the parameterized
// Function profile the operand count must match at every static call site.
export function helperArity(row, functionPort, need) {
  if (row.length === 1) return 0
  need(functionPort && row.length === 2 && (row[1] === 1 || row[1] === 2))
  return row[1]
}

export function takeHelperParameters(stack, arity) {
  return stack.splice(stack.length - arity, arity)
}
