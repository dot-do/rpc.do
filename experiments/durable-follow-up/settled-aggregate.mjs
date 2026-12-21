import { isTwoSettledScalarInputs } from './promise-reaction.mjs'

const opcodes = Object.freeze({
  all: 'promise-all-await', race: 'promise-race-await',
  allSettled: 'promise-all-settled-await', any: 'promise-any-await',
})
const modes = Object.freeze(Object.fromEntries(Object.entries(opcodes).map(([mode, opcode]) => [opcode, mode])))
export const settledAggregateOpcode = (mode) => typeof mode === "string" && Object.hasOwn(opcodes, mode) ? opcodes[mode] : null
export const settledAggregateMode = (opcode) => typeof opcode === "string" && Object.hasOwn(modes, opcode) ? modes[opcode] : null

// Read a bounded, ordered reaction prefix. No state from the caller is
// trusted, no clock/queue is accessed, and the returned records are detached.
// completion is non-null only on the reaction that first settles the aggregate.
export function reduceSettledAggregate(descriptor, completed) {
  if (!descriptor || Object.keys(descriptor).sort().join() !== 'inputs,mode' ||
      !settledAggregateOpcode(descriptor.mode) || !Number.isInteger(completed) || completed < 0 || completed > 2 ||
      !isTwoSettledScalarInputs(descriptor.inputs, ['allSettled', 'any'].includes(descriptor.mode))) {
    throw Error('Invalid settled aggregate descriptor or prefix')
  }
  const { mode, inputs } = descriptor
  const state = { remaining: 2, slots: [null, null], settled: false,
    ...(mode === 'race' ? { firstWins: true } : mode === 'allSettled' ? { allSettled: true } : mode === 'any' ? { any: true } : {}) }
  let completion = null
  function settle(fulfilled, payload) {
    state.settled = true
    completion = { fulfilled, payload }
  }
  for (let i = 0; i < completed; i++) {
    completion = null
    const [fulfilled, scalar] = inputs[i]
    state.remaining--
    switch (mode) {
      case 'allSettled':
        state.slots[i] = fulfilled ? { status: 'fulfilled', value: scalar } : { status: 'rejected', reason: scalar }
        if (state.remaining === 0) settle(true, structuredClone(state.slots))
        break
      case 'any':
        if (!fulfilled) state.slots[i] = scalar
        if (!state.settled && (fulfilled || state.remaining === 0)) {
          settle(fulfilled, fulfilled ? scalar : { name: 'AggregateError', errors: [...state.slots] })
        }
        break
      default:
        if (fulfilled) state.slots[i] = scalar
        if (!state.settled && (mode === 'race' || !fulfilled || state.remaining === 0)) {
          settle(fulfilled, fulfilled && mode === 'all' ? [...state.slots] : scalar)
        }
    }
  }
  return { state, completion }
}
