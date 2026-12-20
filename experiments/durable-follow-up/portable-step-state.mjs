import { isDeepStrictEqual } from 'node:util'
import { afterCleanup, completion } from './portable-completion.mjs'
import { observeScalar, finishFunction } from './portable-function-port.mjs'
import { applyEagerOperator } from './portable-operators.mjs'
import { pauseFunctionFormat } from './portable-pause.mjs'

const tag = 'explicit-stack-state/2'
const need = (ok) => { if (!ok) throw Error('Outside the explicit stack-state profile') }
const exact = (v, keys) => v && typeof v === 'object' && Object.keys(v).sort().join() === keys
const integer = (v) => Number.isSafeInteger(v) && Math.abs(v) <= 1_000_000 && !Object.is(v, -0)
const binary = new Set(['+', '-', '*'])
const shortCircuit = new Set(['&&', '||'])
const validLabel = (v) => typeof v === 'string' && /^[a-z][a-z0-9-]{0,15}$/.test(v)
const pin = (plan) => JSON.stringify([plan.format, plan.initial, plan.instructions, plan.cleanup, plan.helper])

// Independently admit an intentionally strict intersection of the stack
// plans. Only forward short-circuit branches; no helper, handlers, or host state.
function admit(plan) {
  need(exact(plan, 'cleanup,format,helper,initial,instructions') && plan.format === pauseFunctionFormat &&
    plan.initial === null && plan.helper === null)
  function block(rows, cleanup) {
    need(Array.isArray(rows) && rows.length > 0 && rows.length <= 42)
    let depth = 0
    const joinDepth = new Map()
    for (const [index, row] of rows.entries()) {
      need((!joinDepth.has(index) || joinDepth.get(index) === depth) && Array.isArray(row))
      const [op, arg] = row
      if (op === 'push' || op === 'await') {
        need(row.length === 2 && (op === 'push' ? integer(arg) || typeof arg === 'boolean' : validLabel(arg)))
        depth++
        continue
      }
      if (shortCircuit.has(op)) {
        need(row.length === 2 && depth >= 1 && Number.isInteger(arg) && arg > index + 1 && arg < rows.length &&
          (!joinDepth.has(arg) || joinDepth.get(arg) === depth))
        joinDepth.set(arg, depth)
        depth--
        continue
      }
      need(row.length === 1)
      if (binary.has(op)) { need(depth >= 2); depth-- }
      else if (op === 'getCell') depth++
      else if (op === 'setCell') need(depth >= 1)
      else if (op === 'observe' || op === 'drop') { need(depth === 1); depth-- }
      else {
        need((op === 'return' || op === 'throw') && depth === 1 && index === rows.length - 1)
        depth--
      }
    }
    need(depth === 0 && (['return', 'throw'].includes(rows.at(-1)[0]) ||
      cleanup && ['drop', 'observe'].includes(rows.at(-1)[0])))
  }
  block(plan.instructions, false)
  if (plan.cleanup !== null) block(plan.cleanup, true)
}

function initial(plan, input) {
  return { format: tag, plan: pin(plan), input, steps: 0, frame: { phase: 'body', pc: 0, operands: [] },
    cells: { entry: input }, tape: [], pending: null, outcome: null, replies: [] }
}

function leave(plan, state, completionRecord) {
  if (state.frame.phase === 'body' && plan.cleanup !== null) {
    state.pending = completionRecord
    state.frame = { phase: 'cleanup', pc: 0, operands: [] }
  } else {
    const result = state.pending === null ? completionRecord : afterCleanup(state.pending, completionRecord)
    state.outcome = finishFunction(result, state.tape, need)
    state.pending = null
    state.frame = null
  }
}

function advance(plan, state, reply) {
  need(state.outcome === null && state.steps < 86)
  const { phase, pc, operands } = state.frame
  const rows = phase === 'body' ? plan.instructions : plan.cleanup
  if (pc === rows.length) {
    need(phase === 'cleanup' && reply === undefined)
    leave(plan, state, completion('normal'))
    state.steps++
    return null
  }
  const [op, arg] = rows[pc]
  if (op === 'await') {
    const step = (phase === 'body' ? 0 : plan.instructions.length) + pc
    if (reply === undefined) return { kind: 'pause', label: arg, step }
    need(exact(reply, 'kind,step,value') && reply.step === step &&
      (reply.kind === 'resolve' ? integer(reply.value) :
        reply.kind === 'reject' && typeof reply.value === 'string' && reply.value.length <= 80))
    state.replies.push({ kind: reply.kind, step, value: reply.value })
    if (reply.kind === 'reject') leave(plan, state, completion('throw', reply.value))
    else { operands.push(reply.value); state.frame.pc++ }
  } else {
    need(reply === undefined)
    if (op === 'push') operands.push(arg)
    else if (op === 'getCell') operands.push(state.cells.entry)
    else if (op === 'setCell') state.cells.entry = operands.at(-1)
    else if (op === 'observe') observeScalar(state.tape, operands.pop(), need)
    else if (op === 'drop') operands.pop()
    else if (shortCircuit.has(op)) {
      const lhs = operands.at(-1)
      if (op === '&&' ? !lhs : lhs) state.frame.pc = arg - 1
      else operands.pop()
    } else if (binary.has(op)) {
      const right = operands.pop()
      const left = operands.pop()
      const value = applyEagerOperator(op, left, right, need)
      need(integer(value))
      operands.push(value)
    } else {
      leave(plan, state, completion(op, operands.pop()))
      state.steps++
      return null
    }
    state.frame.pc++
  }
  state.steps++
  return null
}

export function startExplicitState(plan, input) {
  admit(plan)
  need(integer(input))
  return initial(plan, input)
}

// Reconstruct the entire prefix from the declared input and reply history.
// State supplied by a transport never supplies trusted cells, frames or tape.
function restore(plan, snapshot) {
  need(exact(snapshot, 'cells,format,frame,input,outcome,pending,plan,replies,steps,tape') &&
    snapshot.format === tag && snapshot.plan === pin(plan) && integer(snapshot.input) &&
    Number.isInteger(snapshot.steps) && snapshot.steps >= 0 && snapshot.steps <= 86 &&
    Array.isArray(snapshot.replies) && snapshot.replies.length <= 84)
  const state = initial(plan, snapshot.input)
  let used = 0
  while (state.steps < snapshot.steps) {
    const pause = advance(plan, state)
    if (pause) {
      need(used < snapshot.replies.length)
      advance(plan, state, snapshot.replies[used++])
    }
  }
  need(used === snapshot.replies.length &&
    isDeepStrictEqual(state, snapshot))
  return state
}

export function stepExplicitState(plan, snapshot, reply) {
  admit(plan)
  const state = restore(plan, snapshot)
  if (state.outcome !== null) { need(reply === undefined); return { kind: 'complete', state } }
  const pause = advance(plan, state, reply)
  if (pause) return { ...pause, state }
  return { kind: state.outcome === null ? 'continue' : 'complete', state }
}

// Qualified physical route: use the same one-step reducer directly. Drain
// trusted local state between pauses; restore once for each incoming reply.
function drain(plan, state) {
  while (state.outcome === null) {
    const pause = advance(plan, state)
    if (pause) return { ...pause, checkpoint: state }
  }
  return state.outcome
}

export function startSteppedPauseFunction(plan, input) {
  return drain(plan, startExplicitState(plan, input))
}

export function resumeSteppedPauseFunction(plan, checkpoint, reply) {
  admit(plan)
  const state = restore(plan, checkpoint)
  need(state.outcome === null)
  const pause = advance(plan, state)
  need(pause !== null && reply !== undefined)
  advance(plan, state, reply)
  return drain(plan, state)
}
