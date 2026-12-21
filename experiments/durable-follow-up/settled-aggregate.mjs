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
export function reduceSettledAggregate(descriptor, completed, { functionScalars = false } = {}) {
  const scalar = (v) => v === null || typeof v === 'boolean' ||
    Number.isSafeInteger(v) && Math.abs(v) <= 1_000_000 && !Object.is(v, -0)
  const validInputs = (inputs) => functionScalars ?
    Array.isArray(inputs) && inputs.length === 2 && Array.from(inputs).every((entry) =>
      Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'boolean' && scalar(entry[1])) :
    isTwoSettledScalarInputs(inputs, ['allSettled', 'any'].includes(descriptor.mode))
  if (!descriptor || Object.keys(descriptor).sort().join() !== 'inputs,mode' ||
      !settledAggregateOpcode(descriptor.mode) || !Number.isInteger(completed) || completed < 0 || completed > 2 ||
      !validInputs(descriptor.inputs)) {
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
// Pending inputs are a separate profile: arrival order can differ from
// input order. Preserve both explicitly, and consume one to four reactions.
export const reducePendingRace = (reactions) => reducePendingAggregate('race', reactions)
export function reducePendingAggregate(mode, reactions, count = 2, { functionReplies = false } = {}) {
  const validPayload = ([, fulfilled, payload]) => functionReplies ?
    (Number.isSafeInteger(payload) && Math.abs(payload) <= 1_000_000 && !Object.is(payload, -0) ||
      !fulfilled && typeof payload === 'string' && payload.length <= 80) :
    Number.isInteger(payload) && payload >= 0 && payload <= 9999
  if (!['race', 'any', 'all', 'allSettled'].includes(mode) || !Number.isInteger(count) || count < 1 || count > 4 || !Array.isArray(reactions) || reactions.length > count ||
      !Array.from(reactions).every((record) => Array.isArray(record) && record.length === 3 &&
        Number.isInteger(record[0]) && record[0] >= 0 && record[0] < count && typeof record[1] === 'boolean' &&
        validPayload(record)) ||
      new Set(reactions.map(([index]) => index)).size !== reactions.length) throw Error('Invalid pending race reaction prefix')
  const slots = Array(count).fill(null)
  for (const [index, fulfilled, payload] of reactions) slots[index] = { fulfilled, payload }
  const winningIndex = reactions.findIndex(([, fulfilled]) => mode === 'race' || (mode === 'any' ? fulfilled : mode === 'all' && !fulfilled))
  const last = reactions.length - 1
  const allConsumed = winningIndex < 0 && reactions.length === count
  const completion = winningIndex >= 0 && winningIndex === last ? { ...slots[reactions[last][0]] } :
    allConsumed ? (mode === 'allSettled' ? { fulfilled: true, payload: slots.map(({ fulfilled, payload }) =>
      fulfilled ? { status: 'fulfilled', value: payload } : { status: 'rejected', reason: payload }) } :
      mode === 'all' ? { fulfilled: true, payload: slots.map(({ payload }) => payload) } :
      { fulfilled: false, payload: { name: 'AggregateError', errors: slots.map(({ payload }) => payload) } }) : null
  return {
    state: { slots, arrived: reactions.map(([index]) => index), settled: winningIndex >= 0 || allConsumed },
    completion,
  }
}
