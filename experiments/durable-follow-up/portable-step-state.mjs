import { reducePendingAggregate } from './settled-aggregate.mjs'
import { admitSpecialNumber, decodeSpecialNumber, isSpecialNumber, admitTaggedBigInt, decodeTaggedBigInt, isTaggedBigInt } from './portable-special-number.mjs'
import { advanceArrayCursor, drainArrayCursor } from './portable-array-cursor.mjs'
import { isDeepStrictEqual, types } from 'node:util'
import { admitLoops, executionStepLimit, makeLoopPending, pauseOccurrence, reservedRaceStep } from './portable-loop-shape.mjs'
import { admitRestRead, bindHelperParameters, helperCallShape, helperDefaultPrefix, helperOffset, isRestRead, readRest } from './portable-helper-location.mjs'
import { afterCleanup, completion } from './portable-completion.mjs'
import { observeScalar, finishFunction } from './portable-function-port.mjs'
import { applyEagerOperator, skipLazyRight } from './portable-operators.mjs'
import { isBoundedArrayLengthString, isOwnHeapField, pauseFunctionFormat } from './portable-pause.mjs'
import { admitAggregate, admitSettledAwait, isSettledAwait, makeAggregateReaction, makeAwaitReaction, runAggregateReaction, runThenReaction } from './portable-promise-reaction.mjs'

const tag = 'explicit-stack-state/4'
export const booleanReplyFormat = 'portable-boolean-reply/1'
export const scalarReplyFormat = 'portable-scalar-reply/1'
export const valueReplyFormat = 'portable-scalar-reply/2'
export const exactValueReplyFormat = 'portable-scalar-reply/3'
export const bigIntValueReplyFormat = 'portable-scalar-reply/4'
const need = (ok) => { if (!ok) throw Error('Outside the explicit stack-state profile') }
const exact = (v, keys) => v && typeof v === 'object' && Object.keys(v).sort().join() === keys
const integer = (v) => Number.isSafeInteger(v) && Math.abs(v) <= 1_000_000 && !Object.is(v, -0)
const binary = new Set(['+', '-', '*', '%', '<', '==='])
const shortCircuit = new Set(['&&', '||', '??'])
const undefinedScalar = Object.freeze({kind:'portable-undefined'})
const isUndefinedScalar = (value) => value === undefinedScalar
const decodeSteppedScalar = value=>isUndefinedScalar(value)?undefined:decodeTaggedBigInt(decodeSpecialNumber(value))
const isTaggedNumber = value=>isSpecialNumber(value)||isTaggedBigInt(value)
const pendingRequestOps = new Set(['awaitRaceRequests','awaitAnyRequests','awaitAllRequests','awaitAllSettledRequests'])
const observeableBinding = (v) => integer(v) || v === null || typeof v === 'boolean' || isBoundedArrayLengthString(v)
const validLabel = (v) => typeof v === 'string' && /^[a-z][a-z0-9-]{0,15}$/.test(v)
const pin = (plan) => JSON.stringify([plan.format, plan.initial, plan.instructions, plan.cleanup, plan.helper,
  ...(Object.hasOwn(plan, 'handler') ? [plan.handler] : [])])
const frame = (phase) => ({ phase, pc: 0, operands: [] })

// Independently admit an intentionally strict intersection of the stack
// plans. One helper frame and binding-free handler; no hidden host state.
function admit(plan) {
  need((exact(plan, 'cleanup,format,helper,initial,instructions') ||
    exact(plan, 'cleanup,format,handler,helper,initial,instructions')) &&
    plan.format === pauseFunctionFormat && plan.initial === null)
  let calls = 0
  let parameterCount
  let loops = false
  let requestRaces = 0
  let overlap = false
  let overlapAwaits = 0
  let heap = false
  let heapForwarded = false
  let heapComputed = false
  let heapPending = 0
  let heapDeletes = 0
  let lexicalScope = 0
  let heapMethod = false
  let restObject = false
  let methodOpen = false
  let arrayLength = 0
  let arrayIterator = -1
  let arrayRest = false
  let customIterator = -1
  let optionalOps = false
  let closures = false
  let closureCalls = 0
  let iterationClosureAllocs = 0
  const field = isOwnHeapField
  const binding = (i) => i === 0 || i === 1 || heap === 2 &&
    (i === 2 || Array.isArray(i) && i.length === 2 && [0,1,2].includes(i[0]) && [1,2].includes(i[1]) &&
      (heapForwarded || i[0] > 0 && i[1] === 1))
  function block(rows, cleanup, helper = false) {
    need(Array.isArray(rows) && rows.length > 0 && rows.length <= 42)
    let depth = 0
    const joinDepth = new Map()
    const depths = new Map()
    let optionalEnd = 0
    let customFor = null
    let optionalClose
    const optionalRegions = rows.flatMap((row,index) => ['optionalComputedStart','optionalCallStart'].includes(row?.[0]) ? [[index,row[2]]] : [])
    if (admitLoops(rows, need)) { need(!helper); loops = true }
    const prefix = helper ? helperDefaultPrefix(rows, parameterCount, need).pc : 0
    for (const [index, row] of rows.entries()) {
      if (index < prefix) continue
      need((!joinDepth.has(index) || joinDepth.get(index) === depth) && Array.isArray(row))
      depths.set(index, depth)
      const [op, arg] = row
      if (op === 'push' || op === 'await' || op === 'awaitBoolean' || op === 'awaitScalar' || op === 'awaitValue' || op === 'awaitExactValue' || op === 'awaitBigIntValue') {
        need(row.length === 2 && (op === 'push' ? integer(arg) || typeof arg === 'boolean' : validLabel(arg)))
        depth++
        continue
      }
      if (['customForNext','customForValue','customForBreak','customForBack','customForThrow','customForEnd'].includes(op)) {
        need(rows === plan.instructions)
        if (op === 'customForNext') {
          need(customIterator === 0 && customFor === null && index===1 && row.length===2 && depth===0 &&
            Number.isInteger(arg) && arg > index+1 && rows[arg]?.[0] === 'customForEnd' &&
            ['customForBack','customForBreak','customForThrow'].includes(rows[arg-1]?.[0]))
          customFor={start:index,end:arg}
        } else {
          need(customFor && index>customFor.start && index<=customFor.end)
          if(op==='customForValue'){need(row.length===1 && index<customFor.end-1);depth++}
          else if(op==='customForEnd'){need(index===customFor.end && row.length===1 && depth===0);customIterator=-2}
          else {
            need(index===customFor.end-1)
            if(op==='customForThrow'){need(row.length===1 && depth===1);depth--}
            else need(row.length===2 && depth===0 && arg===(op==='customForBack'?customFor.start:customFor.end))
          }
        }
        continue
      }
      if (['customIteratorInit','customIteratorNext','customIteratorClose'].includes(op)) {
        need(rows === plan.instructions && depth === 0 && row.length === (op === 'customIteratorInit' ? 2 : 1))
        if (op === 'customIteratorInit') {
          need(customIterator === -1 && index === 0 && Array.isArray(arg) && arg.length === 4 &&
            Number.isInteger(arg[0]) && arg[0] >= 0 && arg[0] <= 2 &&
            (arg[1] === null || integer(arg[1])) && integer(arg[2]) && (arg[3] === null || integer(arg[3])))
          customIterator=0
        } else if (op === 'customIteratorNext') {
          need(customIterator >= 0 && customIterator < 2)
          customIterator++;depth++
        } else {
          need(customIterator > 0)
          customIterator=-2
        }
        continue
      }
      if (['arrayIteratorStart','arrayIteratorAdvance','arrayIteratorEnd','arrayIteratorRest'].includes(op)) {
        need(rows === plan.instructions && arrayLength > 0 && row.length === (['arrayIteratorEnd','arrayIteratorRest'].includes(op) ? 1 : 2) && depth === 0)
        if (op === 'arrayIteratorStart') {
          need(arrayIterator === -1 && (arg === 0 || arg === 1))
          arrayIterator=0
        } else if (op === 'arrayIteratorEnd' || op === 'arrayIteratorRest') {
          need(arrayIterator >= (op === 'arrayIteratorRest' ? 0 : 1))
          arrayRest=op === 'arrayIteratorRest'
          arrayIterator=-2
        } else {
          need(arrayIterator >= 0 && arrayIterator < 3 && ['elide','take'].includes(arg))
          arrayIterator++
          if (arg === 'take') depth++
        }
        continue
      }
      if (['arrayRestRead','arrayRestLength','arrayRestHas','arrayRestUndefined'].includes(op)) {
        need(rows === plan.instructions && arrayRest && (op === 'arrayRestLength' ? row.length === 1 :
          row.length === 2 && Number.isInteger(arg) && arg >= 0 && arg <= 2))
        depth++
        continue
      }
      if (['heapRestCopy','heapRestRead','heapRestHas','heapRestRefSame'].includes(op)) {
        need(rows === plan.instructions && heap && heap !== 3 && !heapMethod && row.length === 2)
        if (op === 'heapRestCopy') {
          need(!restObject && Array.isArray(arg) && arg.length === 2 && [0,1,2].includes(arg[0]) &&
            binding(arg[0]) && Array.isArray(arg[1]) && arg[1].length >= 1 && arg[1].length <= 2 &&
            Array.from(arg[1]).every(field) && new Set(arg[1]).size === arg[1].length && depth === 0)
          restObject=true
        } else {
          need(restObject && (op === 'heapRestRefSame' ? binding(arg) : field(arg)))
          depth++
        }
        continue
      }
      if (op === 'heapDestructureRead') {
        need(rows === plan.instructions && heap && heap !== 3 && row.length === 2 &&
          Array.isArray(arg) && arg.length === 2 && binding(arg[0]) && field(arg[1]))
        depth++
        continue
      }
      if (op === 'defaultUndefined') {
        need(rows === plan.instructions && (heap && (heap !== 3 || arrayIterator > 0) || customIterator > 0) && row.length === 2 && depth >= 1 &&
          Number.isInteger(arg) && arg > index+1 && arg < rows.length && rows[arg]?.[0] === 'setCell' &&
          (!joinDepth.has(arg) || joinDepth.get(arg) === depth))
        joinDepth.set(arg,depth)
        depth--
        continue
      }
      if (['lexEnter','lexInit','lexRead','lexWrite','lexLeave'].includes(op)) {
        need(rows === plan.instructions && row.length === (op === 'lexEnter' ? 2 : 1))
        if (op === 'lexEnter') {
          need(lexicalScope === 0 && depth === 0 && (arg === 'let' || arg === 'const'))
          lexicalScope=1
        } else if (op === 'lexInit') {
          need(lexicalScope === 1 && depth === 1)
          lexicalScope=2;depth--
        } else if (op === 'lexLeave') {
          need(lexicalScope === 2 && depth === 0)
          lexicalScope=3
        } else {
          need(lexicalScope === 1 || lexicalScope === 2)
          if (op === 'lexRead') depth++
          else need(depth >= 1)
        }
        continue
      }
      if (['heapMethodAlloc','heapMethodTarget','heapMethodCall'].includes(op)) {
        need(rows === plan.instructions)
        if (op === 'heapMethodAlloc') {
          need(!heap && index === 1 && depth === 1 && row.length === 2 && Array.isArray(arg) &&
            arg.length === 2 && arg[0] !== arg[1] && Array.from(arg).every(field))
          heap = 1
          heapMethod = true
          depth--
        } else if (op === 'heapMethodTarget') {
          need(heapMethod && !methodOpen && row.length === 2 && (arg === null || arg === 0 || arg === 1))
          methodOpen = true
        } else {
          need(heapMethod && methodOpen && row.length === 1 && depth >= 1)
          methodOpen = false
        }
        continue
      }
      if (op === 'closureIterationInit' || op === 'closureIterationAllocate') {
        need(rows === plan.instructions && depth === 0)
        if (op === 'closureIterationInit') {
          need(!closures && index === 0 && row.length === 2 && validLabel(arg))
          closures = 'iterations'
        } else need(closures === 'iterations' && row.length === 1 && index === ++iterationClosureAllocs && index <= 2)
        continue
      }
      if (['closureAllocate','closureSame','closureCall'].includes(op)) {
        need(rows === plan.instructions && row.length === 2)
        if (op === 'closureAllocate') {
          need(!closures && index === 2 && depth === 2 && validLabel(arg))
          closures=true;depth-=2
        } else {
          need(closures && (closures !== 'iterations' || iterationClosureAllocs === 2))
          const validBinding=(i)=>i===0 || i===1 || i===2 && closures !== 'iterations'
          if (op === 'closureSame') {
            need(Array.isArray(arg) && arg.length === 2 && Array.from(arg).every(validBinding))
            depth++
          } else need(validBinding(arg) && depth >= 1 && ++closureCalls <= 3)
        }
        continue
      }
      if (op === 'optionalComputedStart' || op === 'optionalCallStart') {
        optionalOps=true
        const call=op === 'optionalCallStart'
        const end=call ? 'optionalCallInvoke' : 'optionalComputedSelect'
        need(optionalEnd === 0 && !helper && row.length === 3 && Array.isArray(arg) && arg.length === 2 &&
          (arg[0] === 'heap' && !call ? heap && heap !== 3 && binding(arg[1]) :
            arg[0] === 'closure' && call ? closures && (closures !== 'iterations' || iterationClosureAllocs === 2) &&
              (arg[1] === 0 || arg[1] === 1 || arg[1] === 2 && closures !== 'iterations') && ++closureCalls <= 3 :
              ['null','cell'].includes(arg[0]) && arg[1] === null) &&
          Number.isInteger(row[2]) && row[2] > index+2 && row[2] < rows.length &&
          rows[row[2]-1]?.[0] === end &&
          (!joinDepth.has(row[2]) || joinDepth.get(row[2]) === depth+1))
        joinDepth.set(row[2],depth+1)
        optionalEnd=row[2]-1
        optionalClose=end
        continue
      }
      if (op === 'optionalComputedSelect' || op === 'optionalCallInvoke') {
        need(optionalEnd === index && optionalClose === op && depth >= 1 &&
          (op === 'optionalCallInvoke' ? row.length === 1 : row.length === 2 && Array.isArray(arg) &&
            arg.length === 2 && Array.from(arg).every(field)))
        optionalEnd=0
        continue
      }
      if (op === 'optionalNested') {
        optionalOps=true
        need(row.length === 2 && Array.isArray(arg) && arg.length === 4 && Array.isArray(arg[0]) &&
          arg[0].length === 2 && field(arg[1]) && field(arg[2]) && typeof arg[3] === 'boolean')
        const [receiver,ref]=arg[0]
        need(receiver === 'heap' ? heap && heap !== 3 && binding(ref) : ['null','cell'].includes(receiver) && ref === null)
        depth++
        continue
      }
      if (op === 'optionalOwn' || op === 'optionalIsUndefined') {
        optionalOps = true
        if (op === 'optionalOwn') {
          need(row.length === 2 && Array.isArray(arg) && arg.length === 3 && field(arg[2]) &&
            (arg[0] === 'heap' ? heap && heap !== 3 && binding(arg[1]) :
              ['null','cell'].includes(arg[0]) && arg[1] === null))
          depth++
        } else need(row.length === 1 && depth >= 1)
        continue
      }
      if (typeof op === 'string' && op.startsWith('heapArray')) {
        need(rows === plan.instructions && row.length === 2)
        if (op === 'heapArrayAlloc') {
          need(!heap && Number.isInteger(arg) && arg >= 1 && arg <= 3 && index === arg && depth === arg)
          heap=3
          arrayLength=arg
          depth-=arg
        } else {
          need(arrayLength > 0)
          if (op === 'heapArrayLength' || op === 'heapArrayResizeDynamic') need(arg === 0 || arg === 1)
          else if (op === 'heapArrayLengthString') need(isBoundedArrayLengthString(arg) && rows[index+1]?.[0] === 'heapArrayResizeDynamic')
          else if (op === 'heapArrayLengthNumber') need(typeof arg === 'number' && Number.isFinite(arg) &&
            Math.abs(arg) <= 4294967296 && !Object.is(arg,-0) && rows[index+1]?.[0] === 'heapArrayResizeDynamic')
          else need(['heapArrayRead','heapArrayWrite','heapArrayHas','heapArrayDelete','heapArrayResize'].includes(op) &&
            Array.isArray(arg) && arg.length === 2 && [0,1].includes(arg[0]) &&
            Number.isInteger(arg[1]) && arg[1] >= 0 && arg[1] < (op === 'heapArrayResize' ? 4 : 3))
          if (op === 'heapArrayWrite' || op === 'heapArrayResizeDynamic') need(depth >= 1)
          else depth++
        }
        continue
      }
      if (typeof op === 'string' && op.startsWith('heapComputed')) {
        need(rows === plan.instructions && heap && heap !== 3)
        heapComputed = true
        if (op === 'heapComputedTarget') {
          need(row.length === 2 && heapPending === 0 && binding(arg))
          heapPending = 1
        } else if (op === 'heapComputedSelect' || op === 'heapComputedKey') {
          need(row.length === 2 && heapPending === 1)
          if (op === 'heapComputedKey') need(field(arg))
          else {
            need(depth >= 1 && Array.isArray(arg) && arg.length === 2 && Array.from(arg).every(field))
            depth--
          }
          heapPending = 2
        } else {
          need(row.length === 1 && heapPending === 2 && (op === 'heapComputedRead' || op === 'heapComputedWrite' && depth >= 1))
          if (op === 'heapComputedRead') depth++
          heapPending = 0
        }
        continue
      }
      if (op === 'heapForward') {
        need(rows === plan.instructions && heap === 2 && !heapForwarded && row.length === 1 && depth === 0)
        heapForwarded = true
        continue
      }
      if (['heapGraphAlloc','heapAlloc','heapRead','heapWrite','heapSame','heapDelete','heapHas'].includes(op)) {
        need(row.length === 2 && rows === plan.instructions)
        if (op === 'heapAlloc' || op === 'heapGraphAlloc') {
          const count = op === 'heapAlloc' ? 1 : 2
          need(!heap && index === count && depth === count &&
            (count === 1 ? field(arg) : Array.isArray(arg) && arg.length === 2 && field(arg[0]) && field(arg[1]) && arg[0] !== arg[1]))
          heap = count
          depth -= count
        } else {
          need(heap && (heap !== 3 || op === 'heapSame') && (op === 'heapSame' ? Array.isArray(arg) && arg.length === 2 && Array.from(arg).every(binding) : binding(arg)))
          if (op === 'heapDelete') need(++heapDeletes === 1)
          if (op === 'heapWrite') need(depth >= 1)
          else depth++
        }
        continue
      }
      if (op === 'initOverlap') {
        need(rows === plan.instructions && index === 0 && row.length === 2 && Array.isArray(arg) &&
          arg.length === 2 && Array.from(arg).every((pair) => Array.isArray(pair) && pair.length === 2 && Array.from(pair).every(validLabel)))
        overlap = true
        continue
      }
      if (op === 'awaitOverlap') {
        need(rows === plan.instructions && overlap && row.length === 2 && arg === overlapAwaits && ++overlapAwaits <= 2)
        depth++
        continue
      }
      if (pendingRequestOps.has(op)) {
        need(!helper && !cleanup && rows === plan.instructions && ++requestRaces <= 2 &&
          ((op === 'awaitAllRequests' || op === 'awaitAllSettledRequests') ? row.length === 3 && Number.isInteger(row[2]) && row[2] >= 0 && row[2] < arg?.length : row.length === 2) &&
          Array.isArray(arg) && arg.length >= 1 && arg.length <= 4 && Array.from(arg).every(validLabel))
        depth++
        continue
      }
      if (['awaitAllIndex','awaitRace','awaitAny','awaitAllSettledField'].includes(op)) {
        need(depth >= 2)
        admitAggregate(row, need)
        depth--
        continue
      }
      if (isSettledAwait(op)) {
        need(depth >= 1)
        admitSettledAwait(row, need)
        continue
      }
      if (op === 'loopFalse' || op === 'loopIfFalse') {
        need(depth === 1)
        joinDepth.set(arg, 0)
        depth--
        continue
      }
      if (op === 'loopReturn' || op === 'loopThrow') { need(depth === 1); depth--; continue }
      if (op === 'loopBack' || op === 'loopContinue') {
        need(depth === 0 && depths.get(arg) === 0)
        continue
      }
      if (op === 'loopOverride') {
        need(depth === 0)
        if (arg > index) joinDepth.set(arg,0)
        else need(depths.get(arg) === 0)
        continue
      }
      if (op === 'loopBreak') {
        need(depth === 0)
        joinDepth.set(arg, 0)
        continue
      }
      if (shortCircuit.has(op)) {
        need(!customFor)
        need(optionalRegions.every(([start,end]) => (index > start && index < end) === (arg > start && arg < end)))
        need(row.length === 2 && depth >= 1 && Number.isInteger(arg) && arg > index + 1 && arg < rows.length &&
          (!joinDepth.has(arg) || joinDepth.get(arg) === depth))
        joinDepth.set(arg, depth)
        depth--
        continue
      }
      if (op === 'loopProtect' || op === 'loopResume') { need(depth === 0); continue }
      if (op === 'callHelper') {
        const { arity, count } = helperCallShape(row, true, plan.helper, need)
        need(!helper && ++calls <= 2 && depth >= count &&
          (parameterCount === undefined || parameterCount === arity))
        parameterCount = arity
        depth += 1 - count
        continue
      }
      if (isRestRead(op)) {
        admitRestRead(row, helper, rows, need)
        depth++
        continue
      }
      if (op === 'getHelperParam') {
        need(helper && row.length === 2 && Number.isInteger(arg) && arg >= 0 && arg < parameterCount)
        depth++
        continue
      }
      need(row.length === 1)
      if (binary.has(op)) { need(depth >= 2); depth-- }
      else if (op === 'getCell' || op === 'pushNull') depth++
      else if (op === 'setCell') need(depth >= 1)
      else if (op === 'observe' || op === 'drop') { need(depth === 1); depth-- }
      else {
        need((op === 'return' || op === 'throw') && depth === 1 && index === rows.length - 1)
        depth--
      }
    }
    need(optionalEnd === 0 && depth === 0 && (['return', 'throw'].includes(rows.at(-1)[0]) ||
      cleanup && ['drop', 'observe'].includes(rows.at(-1)[0])))
  }
  block(plan.instructions, false)
  if (plan.cleanup !== null) block(plan.cleanup, true)
  if (Object.hasOwn(plan, 'handler')) block(plan.handler, false)
  if (plan.helper !== null) {
    need(calls >= 1)
    block(plan.helper, false, true)
  }
  if (lexicalScope) need(lexicalScope === 3 && !loops && !optionalOps && !overlap && !requestRaces &&
    !closures && !heap && plan.helper === null && plan.instructions.every(([op]) => !shortCircuit.has(op)))
  if (closures) need(closureCalls > 0 && !loops && !overlap && !requestRaces && !heap && plan.helper === null)
  need(arrayIterator < 0 && customIterator < 0)
  if (customIterator === -2) need(!loops && !overlap && !requestRaces && !heap && !closures && plan.helper === null)
  if (optionalOps) need(!loops)
  if (heapComputed) need(heapPending === 0)
  if (heapMethod) need(!methodOpen && !optionalOps && plan.instructions.every(([op]) => !shortCircuit.has(op)))
  if (heapForwarded || heapComputed) need(plan.instructions.every(([op]) => !shortCircuit.has(op)))
  if (heap) need(!loops && !overlap && !requestRaces && plan.helper === null)
  if (overlap) need(overlapAwaits === 2 && !loops && !requestRaces && plan.helper === null &&
    plan.instructions.every(([op]) => op !== 'await' && !shortCircuit.has(op)))
  if (loops) need(requestRaces === 0)
  if (loops) need([plan.instructions, plan.cleanup, plan.handler].every((rows) =>
    !rows || rows.every(([op]) => op !== 'callHelper')))
}

const validRaceOwner = (owner) => typeof owner === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(owner)

function initial(plan, input, raceOwner) {
  return { format: tag, plan: pin(plan), input, steps: 0, frame: frame('body'), caller: null,
    cells: { entry: input }, tape: [], ...(raceOwner === undefined ? {} : { raceOwner }), pending: null, loopPending: null, outcome: null, replies: [] }
}

function closeCustomIterator(state, pending) {
  const iterator=state.frame.customIterator
  if (!iterator || iterator.done || iterator.closed) return pending
  iterator.closed=true
  observeScalar(state.tape,iterator.observation,need)
  if (pending.kind === 'throw' || iterator.closeThrow === null) return pending
  return completion('throw',iterator.closeThrow)
}

function leave(plan, state, completionRecord) {
  completionRecord=closeCustomIterator(state,completionRecord)
  state.loopPending = null
  if (state.frame.phase === 'helper') {
    need(state.caller !== null)
    state.frame = state.caller
    state.caller = null
    if (completionRecord.kind === 'return') {
      state.frame.operands.push(completionRecord.value)
      state.frame.pc++
      return
    }
  }
  if (state.frame.phase === 'body' && completionRecord.kind === 'throw' && Object.hasOwn(plan, 'handler')) {
    state.frame = frame('handler')
  } else if ((state.frame.phase === 'body' || state.frame.phase === 'handler') && plan.cleanup !== null) {
    state.pending = completionRecord
    state.frame = frame('cleanup')
  } else {
    const result = state.pending === null ? completionRecord : afterCleanup(state.pending, completionRecord)
    state.outcome = isTaggedNumber(result.value)&&['return','throw'].includes(result.kind)?
      {result,observations:state.tape}:finishFunction(result,state.tape,need)
    state.pending = null
    state.frame = null
  }
}

function codeSection(plan, phase, caller) {
  const body = plan.instructions.length
  const cleanup = plan.cleanup?.length ?? 0
  if (phase === 'body') return [plan.instructions, 0]
  if (phase === 'cleanup') return [plan.cleanup, body]
  if (phase === 'helper') return [plan.helper, helperOffset(plan, caller.phase, caller.pc)]
  need(phase === 'handler')
  return [plan.handler, body + cleanup + (plan.helper?.length ?? 0)]
}

function resizeArray(array,length) {
  if (length < array.length) array.slots.splice(length)
  while (array.slots.length < length) array.slots.push({present:false})
  array.length=length
}

function admitTypedReply(reply, step, profile) {
  need(reply && typeof reply === 'object' && !types.isProxy(reply) &&
    (Object.getPrototypeOf(reply) === Object.prototype || Object.getPrototypeOf(reply) === null))
  const fields=Object.getOwnPropertyDescriptors(reply)
  const names=profile === booleanReplyFormat ? ['format','kind','step','value'] : ['format','kind','step','type','value']
  need(Reflect.ownKeys(fields).length === names.length && names.every((key) =>
    Object.hasOwn(fields,key) && Object.hasOwn(fields[key],'value') && fields[key].enumerable))
  const {format,kind,step:received,type,value}=Object.fromEntries(Object.entries(fields).map(([key,descriptor])=>[key,descriptor.value]))
  need(format === profile && kind === 'resolve' && received === step)
  if (profile === booleanReplyFormat) need(typeof value === 'boolean')
  else if(profile===bigIntValueReplyFormat&&type==='bigint'){
    return Object.freeze({format,kind,step,type,value:admitTaggedBigInt(value,need)})
  } else if([exactValueReplyFormat,bigIntValueReplyFormat].includes(profile)&&type==='number-special'){
    const tag=admitSpecialNumber(value,need)
    return Object.freeze({format,kind,step,type,value:tag})
  } else if([valueReplyFormat,exactValueReplyFormat,bigIntValueReplyFormat].includes(profile) && type === 'undefined'){
    need(value && typeof value === 'object' && !types.isProxy(value) &&
      [Object.prototype,null].includes(Object.getPrototypeOf(value)))
    const tag=Object.getOwnPropertyDescriptors(value)
    need(Reflect.ownKeys(tag).length===1&&Object.hasOwn(tag,'kind')&&tag.kind.enumerable&&
      Object.hasOwn(tag.kind,'value')&&tag.kind.value==='undefined')
    return Object.freeze({format,kind,step,type,value:Object.freeze({kind:'undefined'})})
  } else need(type === 'null' && value === null || type === 'boolean' && typeof value === 'boolean' ||
    [valueReplyFormat,exactValueReplyFormat,bigIntValueReplyFormat].includes(profile) && type==='number' && integer(value) ||
    type === 'string' && (profile === scalarReplyFormat ? isBoundedArrayLengthString(value) : typeof value==='string'&&value.length<=128))
  return Object.freeze({format,kind,step,...(profile !== booleanReplyFormat ? {type} : {}),value})
}

function advance(plan, state, reply) {
  need(state.outcome === null && state.steps < executionStepLimit)
  const { phase, pc, operands, reaction } = state.frame
  if (reaction) {
    // An internal reaction is a separate deterministic step. A caller
    // cannot see it as a host pause or supply its result.
    need(reply === undefined && reaction.pc === pc)
    if (['all-input','race-input','any-input','all-settled-input'].includes(reaction.kind)) state.frame.reaction = runAggregateReaction(reaction)
    else if (['then', 'finally-frontier', 'adopt-promise', 'forward-adoption'].includes(reaction.kind)) state.frame.reaction = runThenReaction(reaction, need)
    else {
      need(reaction.kind === 'resume-await')
      delete state.frame.reaction
      if (reaction.settled.kind === 'reject') {
        const result = completion('throw', reaction.settled.value)
        if (reaction.settled.error === 'AggregateError') {
          result.error = 'AggregateError'
          result.errors = [...reaction.settled.errors]
        } else if (reaction.settled.error === 'TypeError') result.error = 'TypeError'
        leave(plan, state, result)
      }
      else { operands.push(reaction.settled.value); state.frame.pc++ }
    }
    state.steps++
    return null
  }
  const [rows, offset] = codeSection(plan, phase, state.caller)
  if (pc === rows.length) {
    need(phase === 'cleanup' && reply === undefined)
    leave(plan, state, completion('normal'))
    state.steps++
    return null
  }
  const [op, arg] = rows[pc]
  if (op === 'closureCall' || op === 'optionalCallInvoke') {
    let call=state.frame.closureCall
    if (!call) {
      need(reply === undefined)
      const optional=op === 'optionalCallInvoke' ? state.frame.optionalCallee : null
      if (optional?.kind === 'noncallable') {
        leave(plan,state,{...completion('throw',null),error:'TypeError'})
        state.steps++
        return null
      }
      const closure=state.closures.records[optional ? optional.id : state.closures.bindings[arg]]
      delete state.frame.optionalCallee
      const captured=state.closures.cells[closure.cell]
      const actual=operands.pop()
      need(integer(actual))
      const base=applyEagerOperator('+',captured.value,actual,need)
      need(integer(base))
      state.frame.closureCall={closure:closure.id,environment:closure.environment,cell:closure.cell,base}
      state.steps++
      return null
    }
    const step=pauseOccurrence(offset+pc,state.replies)
    if (reply === undefined) return {kind:'pause',label:state.closures.label,step}
    need(exact(reply,'kind,step,value') && reply.step === step &&
      (reply.kind === 'resolve' ? integer(reply.value) : reply.kind === 'reject' && typeof reply.value === 'string' && reply.value.length <= 80))
    state.replies.push({kind:reply.kind,step,value:reply.value})
    delete state.frame.closureCall
    if(reply.kind === 'reject') leave(plan,state,completion('throw',reply.value))
    else {
      const value=applyEagerOperator('+',call.base,reply.value,need)
      need(integer(value))
      state.closures.cells[call.cell].value=value
      operands.push(value)
      state.frame.pc++
    }
    state.steps++
    return null
  }
  if (op === 'initOverlap') {
    need(reply === undefined && !state.overlap)
    state.overlap = arg.map((labels, group) => ({settled:null, requests:labels.map((label,index) =>
      ({label,step:reservedRaceStep+2048+group*16+index,group}))}))
    state.frame.pc++
    state.steps++
    return null
  }
  if (op === 'awaitOverlap') {
    const current = state.overlap[arg]
    if (current.settled) {
      need(reply === undefined)
      state.frame.reaction = {kind:'resume-await',pc,settled:{kind:current.settled.kind,value:current.settled.value}}
      state.steps++
      return null
    }
    const requests = state.overlap.flatMap((group) => group.settled ? [] : group.requests)
    if (reply === undefined) return {kind:'pause',label:'overlap',step:reservedRaceStep+3072+arg,requests}
    const match = requests.find(({step}) => step === reply.step)
    need(match && exact(reply,'kind,step,value') && (reply.kind === 'resolve' ? integer(reply.value) :
      reply.kind === 'reject' && typeof reply.value === 'string' && reply.value.length <= 80))
    const accepted = {kind:reply.kind,step:reply.step,value:reply.value}
    state.replies.push(accepted)
    state.overlap[match.group].settled = accepted
    state.steps++
    return null
  }
  if (pendingRequestOps.has(op)) {
    const any = op === 'awaitAnyRequests'
    const all = op === 'awaitAllRequests'
    const allSettled = op === 'awaitAllSettledRequests'
    // Keep first-aggregate IDs stable. The second group's reserved lane
    // cannot overlap even when the two source instructions are adjacent.
    const group = rows.slice(0,pc).some(([opcode]) => pendingRequestOps.has(opcode)) ? 1 : 0
    const site = reservedRaceStep + group*512 + 2*(offset + pc)
    const requests = arg.map((label,i) => ({step:site+i,label}))
    const previous = state.requestRace
    const prior = previous?.requests[0]?.step === site ? previous : undefined
    need(!prior || (any || all || allSettled) && prior.winner === null)
    const active = requests.filter(({step}) => !prior?.received.some((delivery) => delivery.step === step))
    if (reply === undefined) return {kind:'pause',label:any ? 'any' : all ? 'all' : allSettled ? 'allSettled' : 'race',step:site+1024,requests:active}
    need(exact(reply,'kind,step,value') && active.some(({step}) => step === reply.step) &&
      (reply.kind === 'resolve' ? integer(reply.value) : reply.kind === 'reject' &&
       typeof reply.value === 'string' && reply.value.length <= 80))
    const accepted = {kind:reply.kind,step:reply.step,value:reply.value}
    state.replies.push(accepted)
    const received = [...(prior?.received ?? []), accepted]
    const mode = any ? 'any' : all ? 'all' : allSettled ? 'allSettled' : 'race'
    const {completion} = reducePendingAggregate(mode, received.map(({step,kind,value}) =>
      [step-site, kind === 'resolve', value]), requests.length, {functionReplies:true})
    const partial = completion === null
    const winner = !partial && (mode === 'race' || any && completion.fulfilled || all && !completion.fulfilled) ? reply.step : null
    if (previous && !prior) {
      need(group === 1 && state.requestRaceHistory === undefined)
      state.requestRaceHistory = [previous]
    }
    state.requestRace = {winner, requests:requests.map((request) => ({
      ...request, status:received.some((delivery) => delivery.step === request.step) ? 'settled' :
        partial ? 'active' : 'detached',
    })), ...(mode !== 'race' ? {mode,received} : {})}
    if (completion) {
      const {fulfilled,payload} = completion
      const settled = fulfilled ? {kind:'resolve',value:allSettled ? payload[rows[pc][2]].status :
        all ? payload[rows[pc][2]] : payload} : any ? {kind:'reject',value:null,error:payload.name,errors:payload.errors} :
        {kind:'reject',value:payload}
      state.frame.reaction = {kind:'resume-await',pc,settled}
    }
    state.steps++
    return null
  }
  if (op === 'await' || op === 'awaitBoolean' || op === 'awaitScalar' || op === 'awaitValue' || op === 'awaitExactValue' || op === 'awaitBigIntValue') {
    const step = pauseOccurrence(offset + pc, state.replies)
    if (op === 'awaitBoolean' || op === 'awaitScalar' || op === 'awaitValue' || op === 'awaitExactValue' || op === 'awaitBigIntValue') {
      const profile=op === 'awaitBoolean' ? booleanReplyFormat : op === 'awaitScalar' ? scalarReplyFormat : op === 'awaitValue' ? valueReplyFormat : op === 'awaitExactValue' ? exactValueReplyFormat : bigIntValueReplyFormat
      if (reply === undefined) return {kind:'pause',label:arg,step,replyFormat:profile}
      const accepted=admitTypedReply(reply,step,profile)
      state.replies.push(accepted)
      operands.push(accepted.type==='undefined'?undefinedScalar:accepted.value)
      state.frame.pc++
      state.steps++
      return null
    }
    if (reply === undefined) return { kind: 'pause', label: arg, step }
    need(exact(reply, 'kind,step,value') && reply.step === step &&
      (reply.kind === 'resolve' ? integer(reply.value) :
        reply.kind === 'reject' && typeof reply.value === 'string' && reply.value.length <= 80))
    state.replies.push({ kind: reply.kind, step, value: reply.value })
    if (reply.kind === 'reject') leave(plan, state, completion('throw', reply.value))
    else { operands.push(reply.value); state.frame.pc++ }
  } else {
    need(reply === undefined)
    if (['awaitAllIndex','awaitRace','awaitAny','awaitAllSettledField'].includes(op)) {
      state.frame.reaction = makeAggregateReaction(rows[pc], pc, operands.splice(-2), offset + pc, state.steps, need)
      state.steps++
      return null
    }
    if (isSettledAwait(op)) {
      const value = operands.pop()
      state.frame.reaction = makeAwaitReaction(rows[pc], pc, value, need, offset + pc, state.steps)
      state.steps++
      return null
    }
    const objectId = (ref) => {
      const [binding,depth] = Array.isArray(ref) ? ref : [ref,0]
      let id = state.heap.bindings[binding]
      for(let i=0;i<depth;i++) id = state.heap.objects[id].reference.target
      return id
    }
    if (op === 'customForNext') {
      const iter=state.frame.customIterator
      if (!iter.done && iter.index++ < iter.limit) iter.current=iter.scalar === null ? undefinedScalar : iter.scalar
      else {iter.done=true;state.frame.pc=arg-1}
    } else if (op === 'customForValue') operands.push(state.frame.customIterator.current)
    else if (op === 'customForEnd') delete state.frame.customIterator
    else if (op === 'customForBack') state.frame.pc=arg-1
    else if (op === 'customForThrow') {
      leave(plan,state,completion('throw',operands.pop()))
      state.steps++
      return null
    } else if (op === 'customForBreak') {
      const closed=closeCustomIterator(state,completion('break',null))
      if(closed.kind==='throw'){leave(plan,state,closed);state.steps++;return null}
      state.frame.pc=arg-1
    } else if (op === 'customIteratorInit') {
      const [limit,scalar,observation,closeThrow]=arg
      state.frame.customIterator={index:0,done:false,closed:false,limit,scalar,observation,closeThrow}
    } else if (op === 'customIteratorNext') {
      const iter=state.frame.customIterator
      let value=undefinedScalar
      if(!iter.done && iter.index++ < iter.limit) value=iter.scalar === null ? undefinedScalar : iter.scalar
      else iter.done=true
      operands.push(value)
    } else if (op === 'customIteratorClose') {
      const closed=closeCustomIterator(state,completion('normal'))
      delete state.frame.customIterator
      if(closed.kind === 'throw'){leave(plan,state,closed);state.steps++;return null}
    } else if (op === 'arrayIteratorStart') {
      state.frame.arrayIterator={id:objectId(arg),index:0,done:false}
    } else if (op === 'arrayIteratorAdvance') {
      const cursor=state.frame.arrayIterator
      const array=state.heap.objects[cursor.id]
      const next=advanceArrayCursor(array,cursor,undefinedScalar)
      if(arg==='take') operands.push(next.value)
    } else if (op === 'arrayIteratorRest') {
      const cursor=state.frame.arrayIterator
      const array=state.heap.objects[cursor.id]
      const entries=drainArrayCursor(array,cursor,undefinedScalar)
      state.heap.arrayRest={id:state.heap.objects.length,entries}
      delete state.frame.arrayIterator
    } else if (op === 'arrayRestLength') operands.push(state.heap.arrayRest.entries.length)
    else if (op === 'arrayRestHas') operands.push(arg < state.heap.arrayRest.entries.length)
    else if (op === 'arrayRestUndefined') operands.push(arg >= state.heap.arrayRest.entries.length ||
      isUndefinedScalar(state.heap.arrayRest.entries[arg]))
    else if (op === 'arrayRestRead') {
      const value=state.heap.arrayRest.entries[arg]
      need(value !== undefined && !isUndefinedScalar(value))
      operands.push(value)
    } else if (op === 'arrayIteratorEnd') delete state.frame.arrayIterator
    else if (op === 'heapRestCopy') {
      const [source,excluded]=arg
      const object=state.heap.objects[objectId(source)]
      const properties=[]
      if (object.present !== false && !excluded.includes(object.field)) properties.push({key:object.field,value:object.value})
      if (object.reference && !excluded.includes(object.reference.field))
        properties.push({key:object.reference.field,reference:object.reference.target})
      state.heap.rest={id:state.heap.objects.length,properties}
    } else if (op === 'heapRestRead' || op === 'heapRestHas') {
      const entry=state.heap.rest.properties.find(({key})=>key===arg)
      if(op==='heapRestHas') operands.push(entry !== undefined)
      else {need(entry && Object.hasOwn(entry,'value'));operands.push(entry.value)}
    } else if (op === 'heapRestRefSame') {
      const edge=state.heap.rest.properties.find((entry)=>Object.hasOwn(entry,'reference'))
      operands.push(edge?.reference === objectId(arg))
    } else if (op === 'heapDestructureRead') {
      const object=state.heap.objects[objectId(arg[0])]
      need(object.reference?.field !== arg[1] && object.method?.field !== arg[1])
      operands.push(object.field === arg[1] && object.present !== false ? object.value : undefinedScalar)
    } else if (op === 'defaultUndefined') {
      if (!isUndefinedScalar(operands.at(-1))) state.frame.pc=arg-1
      else operands.pop()
    } else if (op === 'lexEnter') {
      state.frame.lexical={kind:arg,initialized:false}
    } else if (op === 'lexLeave') delete state.frame.lexical
    else if (op === 'lexInit') {
      const value=operands.pop()
      need(observeableBinding(value))
      state.frame.lexical={...state.frame.lexical,initialized:true,value}
    } else if (op === 'lexRead' || op === 'lexWrite') {
      const lexical=state.frame.lexical
      const error=!lexical.initialized ? 'ReferenceError' : op === 'lexWrite' && lexical.kind === 'const' ? 'TypeError' : null
      if (error) {
        leave(plan,state,{...completion('throw',null),error})
        state.steps++
        return null
      }
      if(op === 'lexRead') operands.push(lexical.value)
      else {
        const value=operands.at(-1)
        need(observeableBinding(value))
        lexical.value=value
      }
    } else if (op === 'heapMethodAlloc') {
      const value=operands.pop()
      need(value === null || typeof value === 'boolean' || integer(value))
      state.heap={bindings:[0,0],objects:[{id:0,field:arg[0],value,method:{field:arg[1],id:0}}]}
    } else if (op === 'heapMethodTarget') {
      const id=arg === null ? null : objectId(arg)
      state.frame.methodTarget={id:0,receiver:id}
    } else if (op === 'heapMethodCall') {
      const target=state.frame.methodTarget
      const value=operands.pop()
      need(integer(value))
      delete state.frame.methodTarget
      let settled
      if (target.receiver === null) {
        settled={kind:'reject',value:null,error:'TypeError'}
      } else {
        const object=state.heap.objects[target.receiver]
        need(object.present !== false && object.method.id === target.id)
        const result=applyEagerOperator('+',object.value,value,need)
        need(integer(result))
        settled={kind:'resolve',value:result}
      }
      state.frame.reaction={kind:'resume-await',pc,settled}
      state.steps++
      return null
    } else if (op === 'closureIterationInit') {
      state.closures={label:arg,iteration:0,bindings:[],records:[],cells:[]}
    } else if (op === 'closureIterationAllocate') {
      const table=state.closures
      const id=table.records.length
      table.records.push({id,environment:id,cell:id})
      table.cells.push({id,value:table.iteration})
      table.bindings.push(id)
      table.iteration++
    } else if (op === 'closureAllocate') {
      const values=operands.splice(-2)
      need(values.every(integer))
      state.closures={label:arg,bindings:[0,1,0],records:[{id:0,environment:0,cell:0},{id:1,environment:1,cell:1}],
        cells:values.map((value,id)=>({id,value}))}
    } else if (op === 'closureSame') operands.push(state.closures.bindings[arg[0]] === state.closures.bindings[arg[1]])
    else if (op === 'optionalCallStart') {
      const [kind,ref]=arg
      if (kind === 'closure') state.frame.optionalCallee={kind,id:state.closures.bindings[ref]}
      else if (kind === 'null' || state.cells.entry === null) {
        state.frame.pc=rows[pc][2]-1
        state.frame.reaction={kind:'resume-await',pc:rows[pc][2]-1,settled:{kind:'resolve',value:undefinedScalar}}
        state.steps++
        return null
      } else {
        const value=state.cells.entry
        need(typeof value === 'boolean' || typeof value === 'string' || integer(value))
        state.frame.optionalCallee={kind:'noncallable'}
      }
    }
    else if (op === 'optionalNested') {
      const [[receiver,ref],first,last,grouped]=arg
      let result
      let error=false
      if (receiver !== 'heap') {
        need(receiver === 'null' || state.cells.entry === null)
        error=grouped
        result=undefinedScalar
      } else {
        const object=state.heap.objects[objectId(ref)]
        if (object.reference?.field === first) {
          const target=state.heap.objects[object.reference.target]
          need(target.reference?.field !== last)
          result=target.field === last && target.present !== false ? target.value : undefinedScalar
        } else {
          const scalar=object.field === first && object.present !== false ? object.value : undefinedScalar
          need(scalar === null || isUndefinedScalar(scalar))
          error=true
        }
      }
      if (error) {
        leave(plan,state,{...completion('throw',null),error:'TypeError'})
        state.steps++
        return null
      }
      operands.push(result)
    } else if (op === 'optionalComputedStart') {
      if (arg[0] === 'heap') state.frame.optionalTarget=objectId(arg[1])
      else {
        need(arg[0] === 'null' || state.cells.entry === null)
        operands.push(undefinedScalar)
        state.frame.pc=rows[pc][2]-1
      }
    } else if (op === 'optionalComputedSelect') {
      const object=state.heap.objects[state.frame.optionalTarget]
      const key=arg[operands.pop() ? 0 : 1]
      need(object && object.reference?.field !== key)
      delete state.frame.optionalTarget
      operands.push(object.field === key && object.present !== false ? object.value : undefinedScalar)
    } else if (op === 'optionalOwn') {
      const [receiver,ref,key] = arg
      if (receiver === 'heap') {
        const object=state.heap.objects[objectId(ref)]
        need(object.reference?.field !== key)
        operands.push(object.field === key && object.present !== false ? object.value : undefinedScalar)
      } else {
        need(receiver === 'null' || state.cells.entry === null)
        operands.push(undefinedScalar)
      }
    } else if (op === 'optionalIsUndefined') operands.push(isUndefinedScalar(operands.pop()))
    else if (op === 'heapArrayAlloc') {
      const values = operands.splice(-arg)
      need(values.every((value) => value === null || typeof value === 'boolean' || integer(value)))
      state.heap = {bindings:[0,0],objects:[{id:0,kind:'array',length:arg,slots:values.map(value=>({present:true,value}))}]}
    } else if (op === 'heapArrayLength') operands.push(state.heap.objects[objectId(arg)].length)
    else if (op === 'heapArrayLengthNumber' || op === 'heapArrayLengthString') operands.push(arg)
    else if (op === 'heapArrayResizeDynamic') {
      const array=state.heap.objects[objectId(arg)]
      const rhs=operands.at(-1)
      need(rhs === null || typeof rhs === 'boolean' || typeof rhs === 'number' || isBoundedArrayLengthString(rhs))
      // Assignment evaluates to the original RHS, not the numeric key.
      const length=rhs === null ? 0 : typeof rhs === 'boolean' ? (rhs ? 1 : 0) : typeof rhs === 'string' ? Number(rhs) : rhs
      if (!Number.isInteger(length) || length < 0 || length > 0xffffffff) {
        leave(plan,state,{...completion('throw',null),error:'RangeError'})
        state.steps++
        return null
      }
      need(length <= 3)
      resizeArray(array,length)
    }
    else if (typeof op === 'string' && op.startsWith('heapArray')) {
      const array=state.heap.objects[objectId(arg[0])]
      const slot=array.slots[arg[1]]
      if(op === 'heapArrayResize') {
        const length=arg[1]
        resizeArray(array,length)
        operands.push(length)
      } else if(op === 'heapArrayDelete') {
        if (slot) array.slots[arg[1]]={present:false}
        operands.push(true)
      } else if(op === 'heapArrayHas') operands.push(slot?.present === true)
      else if(op === 'heapArrayRead') {need(slot?.present);operands.push(slot.value)}
      else {
        need(slot)
        const value=operands.at(-1)
        need(value === null || typeof value === 'boolean' || integer(value))
        array.slots[arg[1]]={present:true,value}
      }
    } else if (op === 'heapComputedTarget') {
      state.frame.heapTarget = {id:objectId(arg)}
    } else if (op === 'heapComputedSelect' || op === 'heapComputedKey') {
      const key = op === 'heapComputedKey' ? arg : arg[operands.pop() ? 0 : 1]
      const object = state.heap.objects[state.frame.heapTarget.id]
      need(object.field === key)
      state.frame.heapTarget.key = key
    } else if (op === 'heapComputedRead' || op === 'heapComputedWrite') {
      const object = state.heap.objects[state.frame.heapTarget.id]
      if (op === 'heapComputedRead') { need(object.present !== false); operands.push(object.value) }
      else {
        const value = operands.at(-1)
        need(value === null || typeof value === 'boolean' || integer(value))
        object.value = value
        delete object.present
      }
      delete state.frame.heapTarget
    } else if (op === 'heapForward') {
      const [first, second] = state.heap.objects
      first.reference = {field:second.reference.field,target:second.id}
    } else if (op === 'heapGraphAlloc') {
      const values = operands.splice(-2)
      need(values.every((value) => value === null || typeof value === 'boolean' || integer(value)))
      state.heap = {bindings:[0,1,1], objects:[
        {id:0,field:arg[0],value:values[0]},
        {id:1,field:arg[0],value:values[1],reference:{field:arg[1],target:0}},
      ]}
    } else if (op === 'heapAlloc') {
      const value = operands.pop()
      need(value === null || typeof value === 'boolean' || integer(value))
      state.heap = { bindings:[0,0], objects:[{id:0, field:arg, value}] }
    } else if (op === 'heapSame') operands.push(objectId(arg[0]) === objectId(arg[1]))
    else if (op === 'heapDelete') {
      const object = state.heap.objects[objectId(arg)]
      delete object.value
      object.present = false
      operands.push(true)
    } else if (op === 'heapHas') operands.push(state.heap.objects[objectId(arg)].present !== false)
    else if (op === 'heapRead') {
      const object = state.heap.objects[objectId(arg)]
      need(object.present !== false)
      operands.push(object.value)
    } else if (op === 'heapWrite') {
      const value = operands.at(-1)
      const object = state.heap.objects[objectId(arg)]
      need(value === null || typeof value === 'boolean' || integer(value))
      object.value = value
      delete object.present
    } else if (op === 'push') operands.push(arg)
    else if (op === 'pushNull') operands.push(null)
    else if (op === 'getCell') operands.push(state.cells.entry)
    else if (op === 'getHelperParam') operands.push(state.frame.parameters[arg])
    else if (isRestRead(op)) operands.push(readRest(rows[pc], state.frame.rest))
    else if (op === 'setCell') { need(!isUndefinedScalar(operands.at(-1))); state.cells.entry = operands.at(-1) }
    else if (op === 'observe') {
      const value=operands.pop()
      if(isTaggedNumber(value)){need(state.tape.length<32);state.tape.push(value)}
      else observeScalar(state.tape,value,need)
    }
    else if (op === 'drop') operands.pop()
    else if (op === 'callHelper') {
      need(state.caller === null)
      const entry = bindHelperParameters(operands, rows[pc], plan.helper, state.cells.entry, need)
      if (entry.error) leave(plan, state, entry.error)
      else {
        state.caller = state.frame
        state.frame = frame('helper')
        state.frame.pc = entry.pc
        if (entry.parameters.length) state.frame.parameters = entry.parameters
        if (entry.rest !== null) state.frame.rest = entry.rest
      }
      state.steps++
      return null
    } else if (op === 'loopProtect') state.loopPending = makeLoopPending(rows[pc],state.cells.entry)
    else if (op === 'loopOverride') {
      const selected=afterCleanup(state.loopPending.record,completion(rows[pc][2],null))
      need(selected.kind === rows[pc][2])
      state.loopPending=null
      state.frame.pc=arg-1
    }
    else if (op === 'loopResume') {
      const selected = afterCleanup(state.loopPending.record, completion('normal'))
      need(selected.kind === 'break' || selected.kind === 'continue')
      state.frame.pc = state.loopPending.target - 1
      state.loopPending = null
    } else if (op === 'loopReturn' || op === 'loopThrow') {
      leave(plan, state, afterCleanup(state.loopPending.record, completion(op === 'loopReturn' ? 'return' : 'throw', operands.pop())))
      state.steps++
      return null
    } else if (op === 'loopBack' || op === 'loopBreak' || op === 'loopContinue') state.frame.pc = arg - 1
    else if (op === 'loopFalse' || op === 'loopIfFalse') { if (!decodeSteppedScalar(operands.pop())) state.frame.pc = arg - 1 }
    else if (shortCircuit.has(op)) {
      const lhs = operands.at(-1)
      if (skipLazyRight(op,decodeSteppedScalar(lhs))) state.frame.pc = arg - 1
      else operands.pop()
    } else if (binary.has(op)) {
      const right = operands.pop()
      const left = operands.pop()
      need(op==='==='||!isTaggedBigInt(left)&&!isTaggedBigInt(right))
      const value = applyEagerOperator(op,decodeSteppedScalar(left),decodeSteppedScalar(right),need)
      need(integer(value) || typeof value === 'boolean')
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

export function startExplicitState(plan, input, { raceOwner } = {}) {
  admit(plan)
  need(integer(input) && (raceOwner === undefined || validRaceOwner(raceOwner)))
  return initial(plan, input, raceOwner)
}

// Reconstruct the entire prefix from the declared input and reply history.
// State supplied by a transport never supplies trusted cells, frames or tape.
function restore(plan, snapshot) {
  const fields = 'caller,cells,format,frame,input,loopPending,outcome,pending,plan,replies,steps,tape'.split(',')
  if (snapshot && Object.hasOwn(snapshot, 'requestRace')) fields.push('requestRace')
  if (snapshot && Object.hasOwn(snapshot, 'requestRaceHistory')) fields.push('requestRaceHistory')
  if (snapshot && Object.hasOwn(snapshot, 'closures')) fields.push('closures')
  if (snapshot && Object.hasOwn(snapshot, 'heap')) fields.push('heap')
  if (snapshot && Object.hasOwn(snapshot, 'overlap')) fields.push('overlap')
  if (snapshot && Object.hasOwn(snapshot, 'raceOwner')) fields.push('raceOwner')
  need(exact(snapshot, fields.sort().join()) &&
    (!Object.hasOwn(snapshot, 'raceOwner') || validRaceOwner(snapshot.raceOwner)) &&
    snapshot.format === tag && snapshot.plan === pin(plan) && integer(snapshot.input) &&
    Number.isInteger(snapshot.steps) && snapshot.steps >= 0 && snapshot.steps <= executionStepLimit &&
    Array.isArray(snapshot.replies) && snapshot.replies.length <= executionStepLimit)
  const state = initial(plan, snapshot.input, snapshot.raceOwner)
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

export function startSteppedPauseFunction(plan, input, options) {
  return drain(plan, startExplicitState(plan, input, options))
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

// A separate, one-shot diagnostic sink. Its authority is an already
// authenticated local execution checkpoint; it has no reference to the
// runtime frame, tape, resume function, or terminal outcome.
export function startDetachedRaceDrain(plan, terminal) {
  admit(plan)
  const state = restore(plan, terminal)
  need(state.outcome !== null && validRaceOwner(state.raceOwner) && state.requestRace?.requests.length === 2 && !state.requestRaceHistory)
  const owner = state.raceOwner
  const loser = state.requestRace.requests.find(({status}) => status === 'detached')
  need(loser)
  let delivered = false
  return Object.freeze({
    deliver(delivery) {
      need(!delivered && exact(delivery,'kind,owner,step,value') && delivery.owner === owner &&
        delivery.step === loser?.step && (delivery.kind === 'resolve' ? integer(delivery.value) :
          delivery.kind === 'reject' && typeof delivery.value === 'string' && delivery.value.length <= 80))
      delivered = true
      return Object.freeze({kind:'detached-race-delivery', owner, step:delivery.step,
        settled:Object.freeze({kind:delivery.kind,value:delivery.value})})
    },
  })
}
