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

// Pending inputs are a separate profile: arrival order can differ from
// input order. Preserve both explicitly, and consume at most two reactions.
export const reducePendingRace = (reactions) => reducePendingAggregate('race', reactions)
export function reducePendingAggregate(mode, reactions, count = 2) {
  if (!['race', 'any', 'all', 'allSettled'].includes(mode) || !Number.isInteger(count) || count < 1 || count > 4 || !Array.isArray(reactions) || reactions.length > count ||
      !Array.from(reactions).every((record) => Array.isArray(record) && record.length === 3 &&
        Number.isInteger(record[0]) && record[0] >= 0 && record[0] < count && typeof record[1] === 'boolean' &&
        Number.isInteger(record[2]) && record[2] >= 0 && record[2] <= 9999) ||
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

export function pendingAggregateSpec(op) {
  if (!Array.isArray(op)) return null
  if (op[0] === 'promise-pending-bounded-await' && op.length === 3 &&
    settledAggregateOpcode(op[1]) && Number.isInteger(op[2]) && op[2] >= 1 && op[2] <= 4) {
    return { mode: op[1], count: op[2] }
  }
  if (op.length !== 1) return null
  const legacy = { 'promise-pending-race-await': 'race', 'promise-pending-any-await': 'any',
    'promise-pending-all-await': 'all', 'promise-pending-all-settled-await': 'allSettled' }
  return Object.hasOwn(legacy, op[0]) ? { mode: legacy[op[0]], count: 2 } : null
}

export function pendingGroupSites(steps) {
  const groups = [], waits = []
  for (const op of steps) {
    if (op?.[0] === 'pending-group-open') {
      const [, label, mode, count] = op
      if (waits.length || groups.length >= 2 || op.length !== 4 || typeof label !== 'string' ||
          !/^[a-z][a-z0-9]{0,23}$/.test(label) || groups.some((g) => g.label === label) ||
          !settledAggregateOpcode(mode) || count !== 2) throw Error('Invalid pending group declaration')
      groups.push({ label, mode, count, occurrence: groups.length + 1 })
    } else if (op?.[0] === 'pending-group-await') {
      if (op.length !== 2 || groups.length !== 2 || waits.length >= 2 || groups[waits.length].label !== op[1]) {
        throw Error('Expected sequential awaits of both declared pending groups')
      }
      waits.push(op[1])
    }
  }
  if (groups.length || waits.length) {
    if (groups.length !== 2 || waits.length !== 2) throw Error('Expected two activated and awaited pending groups')
  }
  return groups
}

// A number selects an all result. A pair selects an own, statically
// present field on an allSettled result. The optional third slot expresses
// strict equality with the fixed 'fulfilled' status, yielding a boolean.
export function bindingProjectionType(selector) {
  return Array.isArray(selector) && selector[1] === 'status'
    ? (selector.length === 3 ? 'boolean' : 'string') : 'number'
}
export function bindingProjectionMode(inputs, selector, statusOnly = false) {
  if (!statusOnly && [0, 1].includes(selector) && isTwoSettledScalarInputs(inputs)) return 'all'
  if (!Array.isArray(selector) || !(selector.length === 2 || (statusOnly && selector.length === 3 && selector[2] === 'fulfilled')) || ![0, 1].includes(selector[0]) ||
      !isTwoSettledScalarInputs(inputs, true)) return null
  if (statusOnly) return selector[1] === 'status' ? 'allSettled' : null
  return selector[1] === (inputs[selector[0]][0] ? 'value' : 'reason') ? 'allSettled' : null
}

// Project only one approved Number/Boolean from a computed aggregate
// completion. This consumes the reducer's private data payload, not a
// caller-supplied language object.
export function projectComputedAggregateScalar(mode,payload,selector){
  if((mode==='race'&&selector===null||mode==='any'&&(selector===null||selector?.[0]==='catch-reason'))&&Number.isInteger(payload))return payload
  if(mode==='any'&&Array.isArray(selector)&&selector[0]==='catch-is-aggregate-error'&&typeof payload==='boolean')return payload
  if(Array.isArray(payload)&&payload.length===2){
    if(mode==='all'&&[0,1].includes(selector)&&payload.every(Number.isInteger))return payload[selector]
    if(mode==='allSettled'&&Array.isArray(selector)&&[0,1].includes(selector[0])){
      const [slot,field,compare]=selector,record=payload[slot]
      if(compare==='fulfilled'&&field==='status'&&['fulfilled','rejected'].includes(record?.status))return record.status===compare
      if(compare===undefined&&(field==='value'&&record?.status==='fulfilled'||field==='reason'&&record?.status==='rejected')&&
          Number.isInteger(record[field]))return record[field]
    }
  }
  throw Error('Invalid computed aggregate projection')
}

export function projectComputedAnyRejection(payload,selector){
  if(payload?.name!=='AggregateError'||!Array.isArray(payload.errors)||payload.errors.length!==2||!payload.errors.every(Number.isInteger))
    throw Error('Invalid internal computed any rejection')
  if(selector?.[0]==='catch-is-aggregate-error')return true
  if(selector?.[0]==='catch-reason'&&[0,1].includes(selector[1]))return payload.errors[selector[1]]
  throw Error('Invalid computed any rejection projection')
}
