// Data-only transition shared by linked lexical closure frames. The runner
// alone resolves which activation/caller can commit the proposed write.
export const closureArgumentName = (value) => typeof value === 'string' &&
  /^[a-z][a-z0-9]{0,23}$/.test(value) && !['pause', 'observe', 'eval', 'arguments'].includes(value)
export const closureNumber = (value) => Number.isInteger(value) && value >= 0 && value <= 9999
export const isClosureDelta = (value) => closureNumber(value) ||
  Array.isArray(value) && value.length === 2 && value[0] === 'argument' && closureArgumentName(value[1])
export function stepClosureAddition(delta, captured, argument, completion) {
  if (!isClosureDelta(delta) || !Number.isSafeInteger(captured) ||
      (Array.isArray(delta) ? !closureNumber(argument) : argument !== undefined) ||
      !['fulfill', 'reject'].includes(completion)) throw Error('Invalid closure transition input')
  if (completion === 'reject') return { kind: 'reject' }
  const value = captured + (Array.isArray(delta) ? argument : delta)
  if (!Number.isSafeInteger(value)) throw Error('Invalid modeled scalar update')
  return { kind: 'return', value, write: { before: captured, after: value } }
}
