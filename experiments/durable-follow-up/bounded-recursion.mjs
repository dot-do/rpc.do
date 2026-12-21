import { withUndefinedBindingDefault } from './undefined-default.mjs'
import { normalCompletion, returnCompletion, throwCompletion, completeFinally, selectCatchValue, controlCompletion } from './language-completion.mjs'
import { closureNumber, closureArgumentName } from './closure-transition.mjs'

export const boundedRecursiveArgument = n => closureNumber(n) && n < 4
export const isBoundedRecursiveBody = body => Array.isArray(body) && body.length === 4 &&
  body[0] === 'bounded-recursion' && closureNumber(body[1]) && closureNumber(body[2]) &&
  ['after', 'before'].includes(body[3])

// Evaluate the two admitted operand orders using ordinary call/return frames.
// The decreasing argument proves fuel before any frame is entered.
function callStack() {
  const frames = []
  return {
    get length() { return frames.length },
    push(frame) {
      if (frames.length >= 3) throw Error('Bounded callable stack exhausted')
      frames.push(frame)
    },
    pop() { return frames.pop() },
  }
}
export function runBoundedRecursiveCall(body, argument) {
  if (!isBoundedRecursiveBody(body) || !boundedRecursiveArgument(argument)) throw Error('Invalid bounded recursive call')
  const [, base, literal, order] = body
  const frames = callStack(), events = []
  for (let n = argument;; --n) {
    events.push(['enter', n])
    if (n === 0) break
    if (order === 'before') events.push(['literal', n, literal])
    frames.push({ n, left: order === 'before' ? literal : undefined })
  }
  let result = base
  events.push(['return', 0, result])
  while (frames.length) {
    const { n, left } = frames.pop()
    if (order === 'after') events.push(['literal', n, literal])
    result = left === undefined ? result + literal : left + result
    events.push(['return', n, result])
  }
  return { result, events }
}

export const isBoundedOrdinaryLeaf = b => Array.isArray(b) && (b.length === 2 || b.length === 3 && b[2] === true) && b[0] === 'bounded-ordinary-leaf' && closureNumber(b[1])
export const isBoundedOrdinaryCaller = b => Array.isArray(b) && (b.length === 5 || b.length === 7 && closureNumber(b[5]) && closureNumber(b[6])) && b[0] === 'bounded-ordinary-caller' &&
  typeof b[1] === 'string' && closureNumber(b[2]) && closureNumber(b[3]) && ['before', 'after'].includes(b[4])
export const isBoundedOrdinaryPair = b => Array.isArray(b) && b.length === 5 && b[0] === 'bounded-ordinary-pair' &&
  typeof b[1] === 'string' && typeof b[3] === 'string' && closureNumber(b[2]) && closureNumber(b[4])
export const isBoundedOrdinaryChoice = b => Array.isArray(b) && b.length === 6 && b[0] === 'bounded-ordinary-choice' &&
  closureNumber(b[1]) && typeof b[2] === 'string' && closureNumber(b[3]) && typeof b[4] === 'string' && closureNumber(b[5])
export const isBoundedOrdinaryBody = b => isBoundedOrdinaryLeaf(b) || isBoundedOrdinaryCaller(b) || isBoundedOrdinaryPair(b) || isBoundedOrdinaryChoice(b) || isBoundedExpressionBody(b)
export const boundedNumericCallable = kind => ['bounded-recursion', 'bounded-ordinary-leaf', 'bounded-ordinary-caller', 'bounded-ordinary-pair', 'bounded-ordinary-choice', 'bounded-ordinary-expression'].includes(kind)
const numeric = value => ['number', value]
const arg = ['argument']
const add = (left, right) => ['add', left, right]
const observed = (value, next) => ['sequence', value, next]
const call = (target, adjustment) => ['call', target, add(arg, numeric(adjustment))]
const choose = (threshold, yes, no) => ['choose', ['less', arg, numeric(threshold)], yes, no]

// The old records remain wire encodings. This typed AST is the only thing
// evaluated; even the new record is recursively checked before normalization.
const withParameterDefaults = body => body[3] ? ['default-parameter', body[3], body[1], body[4]] : body[1]
export function normalizeOrdinaryBody(b) {
  if (isBoundedOrdinaryLeaf(b)) {
    const result = add(arg, numeric(b[1]))
    return b[2] === true ? observed(arg, result) : result
  }
  if (isBoundedOrdinaryCaller(b)) {
    const [, target, adjustment, literal, order, opEffect, argEffect] = b
    let term = ['literal', literal], input = add(arg, numeric(adjustment))
    if (opEffect !== undefined) term = observed(numeric(opEffect), term)
    if (argEffect !== undefined) input = observed(numeric(argEffect), input)
    const invoke = ['call', target, input]
    return order === 'before' ? add(term, invoke) : add(invoke, term)
  }
  if (isBoundedOrdinaryPair(b)) return add(call(b[1], b[2]), call(b[3], b[4]))
  if (isBoundedOrdinaryChoice(b)) return choose(b[1], call(b[2], b[3]), call(b[4], b[5]))
  if (isBoundedExpressionBody(b)) return withParameterDefaults(b)
  return null
}

export const boundedBigIntDecimal = value => typeof value === 'string' && value.trim() === value && /^(0|[1-9][0-9]{0,23})$/.test(value)
export function boundedScalarString(value) {
  if (typeof value !== 'string' || value.length > 64) return false
  for (let i = 0; i < value.length; i++) {
    const unit = value.charCodeAt(i)
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const low = value.charCodeAt(++i)
      if (!(low >= 0xdc00 && low <= 0xdfff)) return false
    } else if (unit >= 0xdc00 && unit <= 0xdfff) return false
  }
  return true
}
function isCountedLoopBody(node, guards = 0) {
  return Array.isArray(node) && (node[0] === 'set' || guards < 2 && node[0] === 'choose' &&
    Array.isArray(node[2]) && node[2][0] === 'loop-control' && isCountedLoopBody(node[3], guards + 1))
}
export function isBoundedExpressionBody(b, ownedCondition = null, ownedAccessor = false, ownedSuper = null, ownedDefaultPair = false) {
  if (!Array.isArray(b) || b[0] !== 'bounded-ordinary-expression') return false
  const pair = ownedDefaultPair && b[2] === 'owned-default-pair'
  const strictTuple = b[2] === 'strict-arguments-tuple', strictArguments = b[2] === 'strict-arguments-number' || strictTuple || pair, rest = restResultHeader(b)
  const nullable = b[2] === 'nullable-second', resultType = expressionResultType(b)
  if (pair ? b.length !== 5 || !isPriorParameterDefault(b[3]) || !isNumericLiteral(b[4]) : strictTuple ? b.length !== 4 || !isPriorParameterDefault(b[3]) : rest || strictArguments ? b.length !== 3 : nullable ? b.length !== 4 || !isTypedScalar(b[3]) || typeof b[3][1] !== 'boolean' :
    resultType !== 'number' ? b.length !== 3 :
    (b.length !== 2 && !([3, 4, 5].includes(b.length) && b[2] === 2)) ||
    b.length >= 4 && !isPriorParameterDefault(b[3]) || b.length === 5 && !isLaterParameterRead(b[4])) return false
  const arity = pair || nullable || strictTuple || b[2] === 2 ? 2 : 1
  let count = 0, writes = 0, maximum = 24
  const check = (node, depth, locals = new Map(), tdz = null, caught = false, loop = false, caseScope = null) => {
    if (!Array.isArray(node) || depth > (loop ? 10 : 6) || ++count > maximum) return null
    const [op, a, c, d, e] = node
    const child = n => check(n, depth + 1, locals, tdz, caught, loop, caseScope)
    if (['local-function-live', 'local-function-capture-tdz', 'local-function-capture-recovery'].includes(op) && depth === 0 && arity === 1 && node.length === 6 &&
        closureArgumentName(a) && closureArgumentName(c) && a !== c && closureNumber(d) &&
        closureNumber(e) && typeof node[5] === 'boolean') return 'number'
    if (op === 'local-function-hoist' && depth === 0 && arity === 1 && node.length === 5 &&
        ['function', 'const'].includes(a) && closureArgumentName(c) && closureNumber(d) && typeof e === 'boolean') return 'number'
    if (op === 'declaration-observation' && depth === 0 && arity === 1 && node.length === 5 &&
        ['var', 'let'].includes(a) && closureArgumentName(c) && child(d) === 'number' && child(e) === 'number') return 'number'
    if (op === 'iteration-captures' && depth === 0 && arity === 1 && node.length === 5 &&
        closureArgumentName(a) && Array.isArray(c) && c.length === 2 && Array.from(c).every(closureArgumentName) &&
        new Set([a, ...c]).size === 3 && typeof d === 'string' && typeof e === 'string') return 'number'
    if (op === 'argument' && node.length === 1 && arity === 1 || op === 'number' && node.length === 2 && closureNumber(a)) return 'number'
    if (['owned-read', 'receiver-read', 'private-read'].includes(op) && node.length === 2 && ownedCondition?.(a, op)) return 'number'
    if (op === 'super-call' && node.length === 3 && Array.isArray(c) && ownedSuper?.(a, c.length) &&
        c.length >= 1 && c.length <= 2 && Array.from(c).every(arg => child(arg) === 'number')) return 'number'
    if (['receiver-set', 'private-set'].includes(op) && ownedAccessor && node.length === 3 && ownedCondition?.(a, op) && child(c) === 'number') return 'number'
    if (op === 'arguments-length' && node.length === 1 && strictArguments) return 'number'
    if (strictArguments && node.length === 2 && [0, 1, 2].includes(a)) {
      if (op === 'arguments-index') return a === 0 ? 'number' : 'rest-scalar'
      if (op === 'arguments-has') return 'boolean'
    }
    if (op === 'parameter-set' && node.length === 3 && strictArguments && !strictTuple && ++writes === 1 &&
        child(a) === 'number' && child(c) === 'number') return 'number'
    if (op === 'rest-length' && node.length === 1 && rest) return 'number'
    if (rest && node.length === 2 && (a === 0 || a === 1)) {
      if (op === 'rest-index') return 'rest-scalar'
      if (op === 'rest-has') return 'boolean'
    }
    if (op === 'parameter' && node.length === 2 && arity === 2 && (a === 0 || a === 1)) return nullable && a === 1 ? 'nullable-scalar' : 'number'
    if (['undefined-value', 'undefined-global'].includes(op) && node.length === 1) return 'undefined'
    if (op === 'bigint' && node.length === 2 && boundedBigIntDecimal(a)) return 'bigint'
    if (op === 'string' && node.length === 2 && boundedScalarString(a)) return 'string'
    if (isTypedScalar(node)) return node[1] === null ? 'null' : 'boolean'
    if (op === 'case-local' && node.length === 2 && caseScope !== null && a === caseScope) return 'number'
    if (op === 'local' && node.length === 2 && typeof a === 'string' && locals.has(a) && a !== tdz && a !== caseScope) return 'number'
    if (['let', 'let-mutable'].includes(op) && node.length === 4 && closureArgumentName(a) && !locals.has(a) && child(c) === 'number')
      return check(d, depth + 1, new Map([...locals, [a, op === 'let-mutable']]), tdz, caught)
    if (op === 'tdz-local' && node.length === 2 && caught === 'tdz' && tdz !== null && a === tdz) return 'number'
    if (op === 'let-shadow' && node.length === 4 && locals.has(a) &&
        check(c, depth + 1, locals, a, caught) === 'number' && !containsLocalRead(c, a))
      return check(d, depth + 1, new Map([...locals, [a, false]]), tdz, caught)
    if (op === 'observe-value' && node.length === 2 && (ownedAccessor || caught || arity === 2 || rest || strictArguments || resultType !== 'number') && child(a) === 'number') return 'number'
    if (op === 'catch-tdz' && node.length === 3 && !caught &&
        check(a, depth + 1, locals, null, 'tdz') === 'number' && containsTdzRead(a) &&
        check(c, depth + 1, locals, null, 'tdz') === 'number') return 'number'

    if (op === 'const-write-error' && node.length === 3 && caught === 'type' &&
        a !== tdz && locals.get(a) === false && Array.isArray(c) && c[0] === 'call' && child(c) === 'number') return 'number'
    if (op === 'catch-const-write' && node.length === 3 && !caught && Array.isArray(a) &&
        a[0] === 'const-write-error' && check(a, depth + 1, locals, null, 'type') === 'number' &&
        check(c, depth + 1, locals, null, 'type') === 'number') return 'number'
    if (op === 'throw-number' && node.length === 2 && (ownedAccessor || ['number', 'root-number', 'finally'].includes(caught)) && child(a) === 'number') return 'number'
    if (op === 'throw-number-at' && node.length === 3 &&
        (a === 1 && caught === 'number' || a === 2 && caught === 'rethrow') && child(c) === 'number') return 'number'
    if (op === 'catch-number' && node.length === 4 && (!caught || caught === 'finally') && closureArgumentName(a) && !locals.has(a) &&
        Array.isArray(c) && ['throw-number', 'throw-number-at', 'add', 'call', 'call-tuple'].includes(c[0]) &&
        check(c, depth + 1, locals, null, 'number') === 'number') {
      const rethrow = Array.isArray(d) && d[0] === 'throw-number-at'
      if (rethrow && (c[0] !== 'throw-number-at' || !Array.isArray(d[2]) || d[2].length !== 2 || d[2][0] !== 'local' || d[2][1] !== a))
        return null
      return check(d, depth + 1, new Map([...locals, [a, false]]), null, rethrow ? 'rethrow' : false)
    }
    if (['finally-return', 'finally-normal'].includes(op) && node.length === 3 && !caught &&
        check(a, depth + 1, locals, null, 'finally') === 'number' &&
        check(c, depth + 1, locals, null, 'finally') === 'number') return 'number'
    if (op === 'catch-parameter-reference' && node.length === 3 && !caught && Array.isArray(a) && a[0] === 'call-tuple' &&
        child(a) === 'number' && child(c) === 'number') return 'number'
    if (['switch-label', 'switch-loop', 'switch-loop-targets'].includes(op) && node.length === 5 && !caught && caseScope === null &&
        ++writes === 1 && locals.get(a) === true && Array.isArray(e) && e.length === 2 &&
        closureArgumentName(e[0]) && (op === 'switch-label' ? !loop : [loop].flat().at(-1) === e[0]) && Array.isArray(d) && d.length === 3 &&
        Array.from(d).every(arm => Array.isArray(arm) && arm.length === 3)) {
      maximum = Math.max(maximum, Array.isArray(loop) ? 58 : 40)
      const validTarget = target => target === true || Array.isArray(target) && target.length === 2 &&
        ['break', 'continue'].includes(target[0]) && [loop].flat().includes(target[1])
      const controls = op === 'switch-loop-targets' ?
        validTarget(d[0][2]) && validTarget(d[1][2]) &&
          (Array.isArray(loop) || !(d[0][2]?.[0] === 'continue' && d[1][2] === true)) :
        d[0][2] === e[0] && d[1][2] === true
      if (closureNumber(d[0][0]) && closureNumber(d[1][0]) && d[0][0] !== d[1][0] && d[2][0] === null &&
          controls && d[2][2] === false && child(c) === 'number' &&
          d.every(arm => child(arm[1]) === 'number') && child(e[1]) === 'number') return op === 'switch-label' ? 'number' : 'iteration-completion'
    }
    if (['switch-case-scope', 'switch-case-shadow'].includes(op) && node.length === 5 && !loop && !caught &&
        caseScope === null && ++writes === 1 && locals.get(a) === true && child(c) === 'number' &&
        closureArgumentName(e) && e !== a && locals.has(e) === (op === 'switch-case-shadow') &&
        Array.isArray(d) && d.length === 3) {
      const [first, second, last] = d, shadow = op === 'switch-case-shadow'
      maximum = Math.max(maximum, shadow ? 44 : 38)
      if (!Array.from(d).every((arm, i) => Array.isArray(arm) && arm.length === (i === 0 ? 4 : 3))) return null
      const scopedChild = value => check(value, depth + 1, locals, tdz, caught, loop, e)
      const knownTest = value => Array.isArray(value) && value[0] === 'call' && scopedChild(value) === 'number'
      const labels = closureNumber(first[0]) && closureNumber(second[0]) && first[0] !== second[0] ||
        shadow && knownTest(first[0]) && knownTest(second[0])
      if (labels && first[2] === false && second[2] === true && last[0] === null && last[2] === false &&
          scopedChild(first[3]) === 'number' && d.every(arm => scopedChild(arm[1]) === 'number')) return 'number'
    }
    if (['switch-number', 'switch-number-tests'].includes(op) && node.length === 4 && !loop && !caught &&
        ++writes === 1 && locals.get(a) === true && child(c) === 'number' && Array.isArray(d) && d.length === 3) {
      const [first, second, third] = d
      const tested = op === 'switch-number-tests'
      maximum = Math.max(maximum, tested ? 36 : 30)
      if (!Array.from(d).every(arm => Array.isArray(arm) && arm.length === 3)) return null
      if (tested) {
        const knownTest = value => Array.isArray(value) && value[0] === 'call' && child(value) === 'number'
        if (first[2] !== false || second[0] !== null || second[2] !== false || third[2] !== true ||
            !knownTest(first[0]) || !knownTest(third[0])) return null
      } else if (!closureNumber(first[0]) || !closureNumber(second[0]) || first[0] === second[0] ||
          first[2] !== false || second[2] !== true || third[0] !== null || third[2] !== false) return null
      if (d.every(arm => child(arm[1]) === 'number')) return 'number'
    }
    if (op === 'for-label' && node.length === 6 && (!loop || typeof loop === 'string' && loop !== node[5]) && !caught && closureArgumentName(a) && !locals.has(a) &&
        (isNumericLiteral(c) || Array.isArray(c) && c.length === 1 && c[0] === 'argument') &&
        child(c) === 'number' && Number.isInteger(d) && d >= 1 && d <= 3 && closureArgumentName(node[5]) &&
        Array.isArray(e) && ['switch-loop', 'switch-loop-targets'].includes(e[0]) &&
        check(e, depth + 1, new Map([...locals, [a, false]]), tdz, caught, loop ? [loop, node[5]] : node[5]) === 'iteration-completion') return loop ? 'iteration-completion' : 'number'
    if (op === 'for-nested-label' && node.length === 6 && !loop && !caught && closureArgumentName(a) && !locals.has(a) &&
        (isNumericLiteral(c) || Array.isArray(c) && c.length === 1 && c[0] === 'argument') &&
        child(c) === 'number' && Number.isInteger(d) && d >= 1 && d <= 3 && closureArgumentName(node[5]) &&
        Array.isArray(e) && e[0] === 'loop-suffix' && Array.isArray(e[1]) && Number.isInteger(e[1][3]) && d * e[1][3] <= 4 &&
        check(e, depth + 1, new Map([...locals, [a, false]]), tdz, caught, node[5]) === 'iteration-completion') return 'number'
    if (op === 'loop-suffix' && node.length === 4 && typeof loop === 'string' && !caught &&
        locals.get(c) === true && Array.isArray(a) && a[0] === 'for-label' &&
        child(a) === 'iteration-completion' && child(d) === 'number') return 'iteration-completion'
    if (op === 'for-count' && node.length === 5 && !loop && !caught && closureArgumentName(a) && !locals.has(a) &&
        Array.isArray(c) && (c.length === 1 && c[0] === 'argument' || isNumericLiteral(c)) &&
        child(c) === 'number' && Number.isInteger(d) && d >= 1 && d <= 3 &&
        isCountedLoopBody(node[4])) {
      if (node[4][0] === 'choose') maximum = 36
      if (['number', 'iteration-completion'].includes(
        check(node[4], depth + 1, new Map([...locals, [a, false]]), tdz, caught, true))) return 'number'
    }
    if (['while-count', 'do-while-count'].includes(op) && node.length === 4 && !loop && !caught && locals.get(a) === true &&
        Number.isInteger(c) && c >= 1 && c <= 3 && Array.isArray(d) && d[0] === 'set' && d[1] !== a) {
      maximum = Math.max(maximum, 30)
      if (check(d, depth + 1, locals, tdz, caught, true) === 'number') return 'number'
    }
    if (op === 'loop-control' && node.length === 2 && loop && (a === 'break' || a === 'continue')) return 'iteration-completion'
    if (op === 'block' && node.length === 3 && child(a) === 'number') return child(c)
    if (op === 'set' && node.length === 4 && ++writes === 1 && a !== tdz && locals.get(a) === true &&
        child(c) === 'number' && (loop || !containsLocalRead(c, a))) return child(d)
    if (node.length === 3 && op === 'call' && typeof a === 'string' && a.length > 0 && a.length <= 64 && child(c) === 'number') return 'number'
    if (node.length === 4 && op === 'typed-call' && typeof a === 'string' && a.length > 0 && a.length <= 64 &&
        ['boolean', 'null', 'string', 'undefined', 'bigint'].includes(c) && child(d) === 'number') return c
    if (rest && (node.length === 3 || node.length === 4 && d === 'boolean') &&
        op === 'call-spread-rest' && typeof a === 'string' && a.length > 0 && a.length <= 64 &&
        child(c) === 'number') return d ?? 'number'
    if ((node.length === 3 || node.length === 4 && d === 'boolean') &&
        op === 'call-rest' && typeof a === 'string' && a.length > 0 && a.length <= 64 &&
        Array.isArray(c) && c.length >= 1 && c.length <= 3 && child(c[0]) === 'number' &&
        Array.from(c.slice(1)).every(node => explicitUndefinedArg(node) || child(node) === 'number')) return d ?? 'number'
    if (node.length === 3 && op === 'call-tuple' && typeof a === 'string' && a.length > 0 && a.length <= 64 &&
        Array.isArray(c) && c.length <= 2 &&
        (c.length === 0 || (omittedParameter(c[0]) || child(c[0]) === 'number') &&
          (c.length === 1 || (child(c[1]) === 'number' || isTypedScalar(c[1]) || explicitUndefinedArg(c[1]))))) return 'number'
    if (node.length === 3 && op === 'strict-scalar-equal') {
      const left = child(a), right = child(c)
      if (left === 'rest-scalar' && ['undefined', 'number'].includes(right) ||
          left === 'nullable-scalar' && (right === 'number' || isTypedScalar(c)) ||
          ['boolean', 'null', 'string', 'undefined', 'bigint'].includes(left) && right === left) return 'boolean'
    }
    if (node.length === 3 && ['add', 'less'].includes(op) && child(a) === 'number' && child(c) === 'number') return op === 'less' ? 'boolean' : 'number'
    if (node.length === 4 && op === 'choose' && child(a) === 'boolean') {
      const yes = child(c), no = child(d)
      if (loop && yes === 'iteration-completion' && ['number', 'iteration-completion'].includes(no)) return yes
      return yes === no && ['number', 'boolean', 'null', 'string', 'undefined', 'bigint'].includes(yes) ? yes : null
    }
    return null
  }
  return check(b[1], 0, new Map(), null, b[1]?.[0] === 'throw-number' ? 'root-number' : false) === resultType
}

function containsLocalRead(node, name) {
  return Array.isArray(node) && (node[0] === 'local' && node[1] === name || node.slice(1).some(n => containsLocalRead(n, name)))
}
const containsTdzRead = node => hasLocalOp(node, 'tdz-local')
const isTypedScalar = node => Array.isArray(node) && node.length === 2 && node[0] === 'scalar' &&
  (node[1] === null || typeof node[1] === 'boolean')
const nullableScalar = value => value === null || typeof value === 'boolean' || Number.isSafeInteger(value)
const restResultHeader = body => ['rest-count', 'rest-boolean-result'].includes(body?.[2])
const expressionResultType = body => ['boolean-result', 'rest-boolean-result'].includes(body?.[2]) ? 'boolean' : body?.[2] === 'null-result' ? 'null' : body?.[2] === 'string-result' ? 'string' : body?.[2] === 'undefined-result' ? 'undefined' : body?.[2] === 'bigint-result' ? 'bigint' : 'number'
export const ordinaryResultType = body => isBoundedExpressionBody(body) ? expressionResultType(body) : 'number'
export const usesUnshadowedUndefined = body => isBoundedExpressionBody(body) && (hasLocalOp(body[1], 'undefined-global') || hasLocalOp(body[1], 'declaration-observation'))
export const usesTypedOrdinaryConsumer = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'typed-call')
export const ordinaryNullable = body => isBoundedExpressionBody(body) && body[2] === 'nullable-second'
const isParamZero = node => Array.isArray(node) && node.length === 2 && node[0] === 'parameter' && node[1] === 0
const isNumericLiteral = node => Array.isArray(node) && node.length === 2 && node[0] === 'number' && closureNumber(node[1])
function isPriorParameterDefault(node) {
  return isNumericLiteral(node) || Array.isArray(node) && node.length === 3 && node[0] === 'add' &&
    isParamZero(node[1]) && isNumericLiteral(node[2])
}
const isLaterParameterRead = node => Array.isArray(node) && node.length === 2 && node[0] === 'parameter' && node[1] === 1
const omittedParameter = node => Array.isArray(node) && node.length === 1 && node[0] === 'omitted-parameter'
const explicitUndefinedArg = node => Array.isArray(node) && node.length === 1 && node[0] === 'explicit-undefined-argument'
export const usesOrdinaryRest = body => isBoundedExpressionBody(body) && (restResultHeader(body) || hasLocalOp(body[1], 'call-rest'))
export const usesStrictArguments = body => isBoundedExpressionBody(body) && body[2] === 'strict-arguments-number'
export const ordinaryStrictTuple = body => isBoundedExpressionBody(body) && body[2] === 'strict-arguments-tuple'
export const ordinaryRest = body => isBoundedExpressionBody(body) && (restResultHeader(body) || body[2] === 'strict-arguments-number')
export const usesOrdinaryRestSpread = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'call-spread-rest')
export const usesOrdinaryRestIndex = body => isBoundedExpressionBody(body) &&
  (hasLocalOp(body[1], 'rest-index') || hasLocalOp(body[1], 'rest-has'))
export const ordinaryHasFirstDefault = body => isBoundedExpressionBody(body) && body.length === 5
export const ordinaryHasDefault = body => isBoundedExpressionBody(body) && body.length >= 4
export const ordinarySiteMatches = (cell, arity, tuple, missingFirst, nullableArg, resultType = 'number', restCall = false, explicitSecond = false) => cell && cell.ordinaryResult === resultType && Boolean(cell.ordinaryRest) === restCall &&
  (restCall ? arity >= 1 && arity <= 3 : tuple ? cell.ordinaryArity === 2 && (!nullableArg || cell.ordinaryNullable) && (!explicitSecond || cell.ordinaryStrictTuple) && (!missingFirst || cell.ordinaryFirstDefault) && (arity === 2 || cell.ordinaryDefault) :
    cell.ordinaryArity === arity)
export const ordinaryArity = body => isBoundedExpressionBody(body) && (body[2] === 2 || body[2] === 'nullable-second' || body[2] === 'strict-arguments-tuple') ? 2 : 1
export const usesParameterReferenceCatch = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'catch-parameter-reference')
export const usesOrdinaryTuple = body => isBoundedExpressionBody(body) && (ordinaryArity(body) === 2 || hasLocalOp(body[1], 'call-tuple'))
export const usesOrdinaryRethrow = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'throw-number-at')
export const usesOrdinaryNormalFinally = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'finally-normal')
export const usesOrdinaryFinally = body => isBoundedExpressionBody(body) && (hasLocalOp(body[1], 'finally-return') || hasLocalOp(body[1], 'finally-normal'))
export const usesOrdinaryFrameUnwind = body => isBoundedExpressionBody(body) &&
  (body[1][0] === 'throw-number' || hasCrossFrameCatch(body[1]))
function hasCrossFrameCatch(node) {
  return Array.isArray(node) && (node[0] === 'catch-number' && node[2][0] !== 'throw-number' ||
    node.slice(1).some(hasCrossFrameCatch))
}
export const usesOrdinaryNumberCatch = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'catch-number')
export const usesOrdinaryConstCatch = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'catch-const-write')
export const usesOrdinaryTdzCatch = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'catch-tdz')
export const usesOrdinaryShadow = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'let-shadow')
export const usesOrdinarySwitchScope = body => isBoundedExpressionBody(body) && (hasLocalOp(body[1], 'switch-case-scope') || hasLocalOp(body[1], 'switch-case-shadow'))
export const usesOrdinaryLocalCaptureRecovery = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'local-function-capture-recovery')
export const usesOrdinaryLocalCaptureTdz = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'local-function-capture-tdz')
export const usesOrdinaryLocalFunctionLive = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'local-function-live')
export const usesOrdinaryLocalFunctionHoist = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'local-function-hoist')
export const usesOrdinaryDeclarationObservation = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'declaration-observation')
export const usesOrdinaryIterationCaptures = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'iteration-captures')
export const usesOrdinaryNestedLabels = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'for-nested-label')
export const usesOrdinaryLoopTargets = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'switch-loop-targets')
export const usesOrdinaryForLabel = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'for-label')
export const usesOrdinarySwitchLabel = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'switch-label')
export const usesOrdinarySwitchShadow = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'switch-case-shadow')
export const usesOrdinarySwitchTests = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'switch-number-tests')
export const usesOrdinarySwitch = body => isBoundedExpressionBody(body) &&
  (hasLocalOp(body[1], 'switch-number') || hasLocalOp(body[1], 'switch-number-tests') || usesOrdinarySwitchScope(body))
export const usesOrdinaryLoopControl = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'loop-control')
export const usesOrdinaryDoWhile = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'do-while-count')
export const usesOrdinaryWhile = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'while-count')
export const usesOrdinaryFor = body => isBoundedExpressionBody(body) && hasLocalOp(body[1], 'for-count')
export const usesOrdinaryLocalWrite = body => isBoundedExpressionBody(body) && (hasLocalOp(body[1], 'set') || usesOrdinarySwitch(body))
export const usesOrdinaryLocalBinding = body => isBoundedExpressionBody(body) && (hasLocalOp(body[1], 'let') || hasLocalOp(body[1], 'let-mutable'))
function hasLocalOp(node, tag) {
  return Array.isArray(node) && (node[0] === tag || node.slice(1).some(child => hasLocalOp(child, tag)))
}

function ordinarySummary(tree, callWeight, choice) {
  if (!tree) return null
  const [op, a, b, c] = tree
  if (op === 'call') {
    const weight = callWeight(a, 1)
    return ordinarySummary(b, callWeight, choice) + weight
  }
  if (op === 'typed-call') {
    const weight = callWeight(a, 1, false, false, false, b)
    return ordinarySummary(c, callWeight, choice) + weight
  }
  if (op === 'call-spread-rest') {
    const weight = callWeight(a, 3, false, false, false, c ?? 'number', true)
    return ordinarySummary(b, callWeight, choice) + weight
  }
  if (op === 'call-rest') {
    const weight = callWeight(a, b.length, false, false, false, c ?? 'number', true)
    return b.reduce((sum, node) => sum + ordinarySummary(node, callWeight, choice), weight)
  }
  if (op === 'call-tuple') {
    const weight = callWeight(a, b.length, true, b.length === 0 || omittedParameter(b[0]), isTypedScalar(b[1]), 'number', false, explicitUndefinedArg(b[1]))
    return b.reduce((sum, node) => sum + ordinarySummary(node, callWeight, choice), weight)
  }
  if (['let', 'let-mutable', 'let-shadow', 'set', 'catch-number'].includes(op)) return ordinarySummary(b, callWeight, choice) + ordinarySummary(c, callWeight, choice)
  if (op === 'choose') return ordinarySummary(a, callWeight, choice) +
    choice(ordinarySummary(b, callWeight, choice), ordinarySummary(c, callWeight, choice))
  if (['switch-label', 'switch-loop', 'switch-loop-targets'].includes(op)) return ordinarySummary(b, callWeight, choice) +
    c.reduce((sum, [, rhs]) => sum + ordinarySummary(rhs, callWeight, choice), 0) + ordinarySummary(tree[4][1], callWeight, choice)
  if (['switch-number', 'switch-number-tests', 'switch-case-scope', 'switch-case-shadow'].includes(op)) {
    const discriminant = ordinarySummary(b, callWeight, choice)
    const tests = op === 'switch-number-tests' || op === 'switch-case-shadow' && Array.isArray(c[0][0]) ? c.reduce((sum, [test]) =>
      sum + ordinarySummary(test, callWeight, choice), 0) : 0
    return discriminant + tests + c.reduce((sum, arm) => sum + (arm.length === 4 ? ordinarySummary(arm[3], callWeight, choice) : 0) +
      ordinarySummary(arm[1], callWeight, choice), 0)
  }
  if (op === 'while-count' || op === 'do-while-count') return b * ordinarySummary(c, callWeight, choice)
  if (op === 'declaration-observation') return ordinarySummary(c, callWeight, choice) + ordinarySummary(tree[4], callWeight, choice)
  if (op === 'iteration-captures') return callWeight(c, 1, false, false, false, 'number') +
    callWeight(tree[4], 1, false, false, false, 'number')
  if (op === 'loop-suffix') return ordinarySummary(a, callWeight, choice) + ordinarySummary(c, callWeight, choice)
  if (['for-count', 'for-label', 'for-nested-label'].includes(op)) return ordinarySummary(b, callWeight, choice) + c * ordinarySummary(tree[4], callWeight, choice)
  if (op === 'default-parameter') return ordinarySummary(a, callWeight, choice) + ordinarySummary(b, callWeight, choice)
  if (op === 'observe-value' || op === 'throw-number') return ordinarySummary(a, callWeight, choice)
  if (op === 'throw-number-at') return ordinarySummary(b, callWeight, choice)
  if (op === 'const-write-error') return ordinarySummary(b, callWeight, choice)
  if (['add', 'less', 'strict-scalar-equal', 'sequence', 'block', 'catch-tdz', 'catch-const-write', 'finally-return', 'finally-normal', 'catch-parameter-reference', 'parameter-set'].includes(op)) return ordinarySummary(a, callWeight, choice) + ordinarySummary(b, callWeight, choice)
  return 0
}
export function ordinaryCallSites(body) {
  const targets = []
  ordinarySummary(normalizeOrdinaryBody(body), (id, arity, tuple = false, missingFirst = false, nullableArg = false, resultType = 'number', restCall = false, explicitSecond = false) => { targets.push([id, arity, tuple, missingFirst, nullableArg, resultType, restCall, explicitSecond]); return 0 }, Math.max)
  return targets
}
export const ordinaryCallees = body => ordinaryCallSites(body).map(([id]) => id)

export const ordinaryCallDepth = (body, earlierDepths = []) => {
  if (!isBoundedOrdinaryBody(body) || earlierDepths.length !== ordinaryCallees(body).length ||
      !earlierDepths.every(d => Number.isInteger(d) && d > 0 && d < 4)) return null
  return 1 + Math.max((usesOrdinaryLocalCaptureRecovery(body) || usesOrdinaryLocalCaptureTdz(body) || usesOrdinaryLocalFunctionLive(body) || usesOrdinaryLocalFunctionHoist(body) && body[1][1] === 'function') ? 1 : 0, ...earlierDepths)
}

export function ordinaryCallBudget(body, earlierBudgets = []) {
  if (!isBoundedOrdinaryBody(body) || earlierBudgets.length !== ordinaryCallees(body).length ||
      !earlierBudgets.every(n => Number.isInteger(n) && n > 0 && n < 15)) return null
  let index = 0
  const budget = (usesOrdinaryLocalFunctionLive(body) || usesOrdinaryLocalCaptureRecovery(body) ? 3 : usesOrdinaryLocalCaptureTdz(body) || usesOrdinaryLocalFunctionHoist(body) && body[1][1] === 'function' ? 2 : 1) + ordinarySummary(normalizeOrdinaryBody(body), () => earlierBudgets[index++], Math.max)
  return budget <= 15 ? budget : null
}

// Normalize the validated wire variants before allocating any frame. Raw
// supplied arguments and mutable/initialized formal bindings are separate.
function ordinaryParameterProfile(body) {
  return {
    arity: ordinaryArity(body), nullable: ordinaryNullable(body), rawRest: ordinaryRest(body),
    strictTuple: ordinaryStrictTuple(body), firstDefault: ordinaryHasFirstDefault(body), secondDefault: ordinaryHasDefault(body),
  }
}
export function addOrdinaryNumbers(left, right) {
  const result = left + right
  if (!Number.isSafeInteger(result)) throw Error('Bounded numeric expression overflow')
  return result
}
export function runBoundedOrdinaryCall(id, body, resolveEarlier, argument, derivedBudget, owned = null) {
  if (!(owned ? owned.validActuals(argument) : boundedRecursiveArgument(argument)) || !Number.isInteger(derivedBudget) || derivedBudget < 1 || derivedBudget > 15)
    throw Error('Invalid bounded ordinary call')
  const omittedActual = Symbol('omitted numeric actual'), explicitUndefined = Symbol('explicit undefined actual')
  const publicActual = argument => Array.isArray(argument) ? Object.freeze(argument.map(v => v === omittedActual ? null : v === explicitUndefined ? { kind: 'undefined' } : v)) : argument
  // A spread produces a dense raw vector, including present undefined.
  // Keep the private undefined marker distinct from the existing omission marker.
  const ownedPair = owned?.defaultPair && body[2] === 'owned-default-pair'
  if (ownedPair) argument = Object.freeze(argument.map(v => v === undefined ? explicitUndefined : v))
  const events = [], frames = [], active = new Set(), completions = new WeakSet()
  const record = event => { events.push(event); owned?.onEvent?.(event) }
  function abrupt(reason, value, origin) {
    const completion = Object.freeze(throwCompletion({ reason, ...(value === undefined ? {} : { value }), ...(origin ? { origin } : {}) }))
    completions.add(completion)
    return completion
  }
  const matches = (value, reason) => value !== null && typeof value === 'object' &&
    completions.has(value) && value.kind === 'throw' && value.reason === reason
  let fuel = derivedBudget
  function invoke(id, body, argument, capture) {
    const tree = owned && isBoundedExpressionBody(body, owned.validKey, owned.accessor === true || owned.arity === 0, owned.validSuper, ownedPair) ? (ownedPair ? withParameterDefaults(body) : body[1]) : normalizeOrdinaryBody(body)
    const { arity, nullable, rawRest, strictTuple, firstDefault, secondDefault } = owned ? { arity: owned.arity, strictTuple: ownedPair, firstDefault: ownedPair, secondDefault: ownedPair } : ordinaryParameterProfile(body)
    const validArgs = arity === 0 ? Array.isArray(argument) && argument.length === 0 : rawRest ? Array.isArray(argument) && argument.length >= 1 && argument.length <= 3 &&
      Number.isSafeInteger(argument[0]) && argument.slice(1).every(v => v === explicitUndefined || Number.isSafeInteger(v)) : arity === 1 ?
      Number.isSafeInteger(argument) : Array.isArray(argument) &&
      (argument.length === 2 && (strictTuple && argument[1] === explicitUndefined ||
        (nullable ? nullableScalar(argument[1]) : Number.isSafeInteger(argument[1]))) ||
        argument.length < 2 && secondDefault) &&
      (Number.isSafeInteger(argument[0]) || (argument.length === 0 || argument[0] === omittedActual || ownedPair && argument[0] === explicitUndefined) && firstDefault)
    if (!fuel-- || active.has(id) || frames.length >= 4 || !tree || !validArgs) throw Error('Invalid bounded ordinary call graph')
    active.add(id)
    record(['enter', id, capture?.cell.uninitialized ? { kind: 'uninitialized-capture', binding: capture.name } : publicActual(argument)])
    const raw = Array.isArray(argument) ? argument : Object.freeze([argument])
    const frame = { id, raw, formals: arity === 2 ? [...raw] : [raw[0]],
      actualCount: raw.length, locals: new Map(), initializingParameters: firstDefault }

    const { locals } = frame
    frames.push(frame)
    function writeLocal(name, rhs) {
      const cell = locals.get(name)
      if (!cell?.mutable) throw Error('Invalid bounded local assignment')
      const before = cell.value
      const after = evaluate(rhs)
      cell.value = after
      record(['set-local', id, name, before, after])
    }
    const loopTargets = []
    function runCountedLoop({ mode, counter, limit, cap, body, target, ancestor, visit }) {
      const ascending = mode === 'for', postTest = mode === 'do-while'
      const cell = locals.get(counter)
      if (!Number.isInteger(cap) || cap < 1 || cap > 3 ||
          (ascending ? !Number.isSafeInteger(limit) || cell : !cell?.mutable ||
            !Number.isSafeInteger(cell.value) || cell.value < 0 || cell.value > cap))
        throw Error('Invalid bounded ordinary loop')
      let index = 0, budget = cap
      while (ascending ? index < limit && index < cap : (postTest && budget === cap) || cell.value > 0) {
        if (budget-- <= 0) throw Error('Ordinary loop budget exhausted')
        const current = ascending ? index : cell.value
        if (ascending) locals.set(counter, { mutable: false, value: current })
        record([mode + '-iteration', id, counter, current, budget])
        let completion
        if (target !== undefined) loopTargets.push(target)
        try { completion = visit ? visit(current, locals.get(counter)) : evaluate(body) } finally {
          if (target !== undefined) loopTargets.pop()
          if (ascending) locals.delete(counter)
        }
        if (completion?.kind === 'break' || completion?.kind === 'continue') {
          if (completion.target !== target) {
            if (ancestor !== undefined && completion.target === ancestor) return completion
            throw Error('Invalid bounded loop target')
          }
          if (target !== undefined) record(['consume-loop-target', id, target, current, completion.kind])
          record(['for-loop-control', id, counter, current, completion.kind])
          if (completion.kind === 'break') break
        }
        if (ascending) index++
        else {
          cell.value--
          record([mode + '-decrement', id, counter, current, cell.value])
        }
      }
      return 0
    }
    function evaluate([op, a, b, c, d, e]) {
      switch (op) {
        case 'argument':
          if (!capture) return frame.formals[0]
          if (capture.cell.uninitialized) {
            record(['throw-captured-reference-error', id, capture.name])
            throw abrupt('reference', undefined, { kind: 'captured-lexical-binding', binding: capture.name })
          }
          return capture.cell.value
        case 'arguments-length': return frame.actualCount
        case 'arguments-has': return a < frame.actualCount
        case 'arguments-index': {
          const value = frame.raw[a]
          return value === explicitUndefined ? undefined : value
        }
        case 'parameter-set': {
          const before = frame.formals[0]
          frame.formals[0] = evaluate(a)
          record(['set-parameter', id, 0, before, frame.formals[0]])
          return evaluate(b)
        }
        case 'rest-length': return frame.actualCount - 1
        case 'rest-has': return a + 1 < frame.actualCount
        case 'rest-index': {
          const value = frame.raw[a + 1]
          return value === explicitUndefined ? undefined : value
        }
        case 'super-call':
          if (!owned?.validSuper?.(a, b.length) || !owned.superCall) throw Error('Invalid owned super method call')
          return owned.superCall(a, b.map(operand => () => evaluate(operand)))
        case 'private-set':
        case 'receiver-set': {
          if (!owned?.validKey(a, op) || !owned.write) throw Error('Invalid ordinary owned write')
          const value = evaluate(b)
          if (!closureNumber(value)) throw new TypeError('Ordinary owned write is not numeric')
          owned.write(a, value, op)
          if (op === 'receiver-set') record(['receiver-set', id, a, value])
          return value
        }
        case 'private-read':
        case 'receiver-read':
        case 'owned-read': {
          if (!owned?.validKey(a, op)) throw Error('Invalid ordinary owned read')
          const value = owned.read(a, op)
          if (!closureNumber(value)) throw new TypeError('Ordinary owned property is not a bounded number')
          if (op !== 'private-read') record([op, id, a, value])
          return value
        }
        case 'parameter':
          if (frame.initializingParameters && a === 1) {
            record(['throw-parameter-reference-error', id, a])
            throw abrupt('reference', undefined, { kind: 'parameter', index: a })
          }
          if (!(nullable && a === 1 ? nullableScalar(frame.formals[a]) : Number.isSafeInteger(frame.formals[a]))) throw Error('Uninitialized bounded parameter')
          return frame.formals[a]
        case 'default-parameter': {
          const applyDefault = (index, value, initializer) => withUndefinedBindingDefault(value, () => {
            const initialized = evaluate(initializer)
            frame.formals[index] = initialized
            record(['default-parameter', id, index, initialized])
            return initialized
          })
          if (c) {
            applyDefault(0, Number.isSafeInteger(frame.formals[0]) ? frame.formals[0] : undefined, c)
            frame.initializingParameters = false
          }
          applyDefault(1, frame.formals.length === 1 || frame.formals[1] === explicitUndefined ? undefined : frame.formals[1], a)
          return evaluate(b)
        }
        case 'local':
          if (!locals.has(a) || locals.get(a).uninitialized) throw Error('Uninitialized bounded local')
          return locals.get(a).value
        case 'set':
          writeLocal(a, b)
          return evaluate(c)
        case 'case-local': {
          const cell = locals.get(a)
          if (!cell?.caseScope) throw Error('Invalid bounded case lexical reference')
          if (cell.uninitialized) {
            record(['throw-case-reference-error', id, a])
            throw abrupt('reference', undefined, { kind: 'switch-case', binding: a })
          }
          return cell.value
        }
        case 'switch-loop-targets':
        case 'switch-loop':
        case 'switch-label':
        case 'switch-case-shadow':
        case 'switch-case-scope':
        case 'switch-number-tests':
        case 'switch-number': {
          // The discriminant is outside the CaseBlock environment.
          const value = evaluate(b), shadow = op === 'switch-case-shadow'
          const tested = op === 'switch-number-tests' || shadow && Array.isArray(c[0][0])
          const scoped = shadow || op === 'switch-case-scope', outer = scoped ? locals.get(d) : undefined
          if (scoped && Boolean(outer) !== shadow) throw Error('Invalid bounded CaseBlock scope')
          if (scoped) locals.set(d, { caseScope: true, uninitialized: true })
          try {
            let start = -1, fallback = -1
            // Search source-ordered tests, skipping default unless all fail.
            // After selecting an entry, bodies fall through without tests.
            for (let index = 0; index < c.length; index++) {
              const [label] = c[index]
              if (label === null) { fallback = index; continue }
              const candidate = tested ? evaluate(label) : label
              if (tested) record(['switch-test', id, index, candidate])
              if (candidate === value) { start = index; break }
            }
            if (start < 0) start = fallback
            if (start < 0) throw Error('Missing bounded switch default')
            const identify = index => tested ? index : c[index][0]
            record(['switch-select', id, value, identify(start)])
            for (let index = start; index < c.length; index++) {
              const [, rhs, breaks, initializer] = c[index], key = identify(index)
              record(['switch-case', id, key])
              if (scoped && initializer) {
                const initial = evaluate(initializer)
                locals.set(d, { caseScope: true, uninitialized: false, value: initial })
                record(['initialize-case-local', id, d, initial])
              }
              writeLocal(a, rhs)
              const target = Array.isArray(breaks) ? breaks[1] : typeof breaks === 'string' ? breaks : undefined
              const completion = breaks ? controlCompletion(Array.isArray(breaks) ? breaks[0] : op === 'switch-loop' && target !== undefined ? 'continue' : 'break', target) : normalCompletion()
              // An unlabeled break stops the switch. Only the enclosing label
              // consumes a labeled break and skips its remaining statements.
              if (completion.target !== undefined) {
                if (op === 'switch-loop' || op === 'switch-loop-targets') return completion
                if (op !== 'switch-label' || completion.target !== d[0]) throw Error('Invalid bounded control target')
                record(['consume-label-break', id, completion.target])
                return 0
              }
              if (completion.kind === 'break') {
                record(['switch-break', id, key])
                break
              }
            }
            if (['switch-label', 'switch-loop', 'switch-loop-targets'].includes(op)) writeLocal(a, d[1])
            return 0
          } finally {
            if (scoped) {
              if (outer) locals.set(d, outer)
              else locals.delete(d)
            }
          }
        }
        case 'tdz-local':
          if (locals.get(a)?.uninitialized !== true) throw Error('Invalid bounded TDZ cell')
          record(['throw-reference-error', id, a])
          throw abrupt('reference')
        case 'const-write-error': {
          const cell = locals.get(a)
          if (!cell || cell.mutable || cell.uninitialized) throw Error('Invalid bounded immutable cell')
          const value = evaluate(b)
          record(['throw-type-error', id, a, value])
          throw abrupt('type')
        }
        case 'catch-parameter-reference':
          try { return evaluate(a) } catch (completion) {
            if (!matches(completion, 'reference') || completion.origin?.kind !== 'parameter') throw completion
            record(['catch-parameter-reference-error', id, completion.origin.index])
            return evaluate(b)
          }
        case 'catch-const-write':
        case 'catch-tdz':
          try { return evaluate(a) } catch (error) {
            const isTdz = op === 'catch-tdz'
            if (!matches(error, isTdz ? 'reference' : 'type')) throw error
            record([isTdz ? 'catch-reference-error' : 'catch-type-error', id])
            return evaluate(b)
          }
        case 'throw-number-at':
        case 'throw-number': {
          const located = op === 'throw-number-at'
          const value = evaluate(located ? b : a)
          const origin = located ? { kind: 'source', site: a } : undefined
          record(['throw-number', id, value, ...(origin ? [origin] : [])])
          throw abrupt('number', value, origin)
        }
        case 'catch-number':
          try { return evaluate(b) } catch (completion) {
            const incoming = selectCatchValue(completion, value => matches(value, 'number'))
            if (!incoming) throw completion
            if (locals.has(a)) throw Error('Invalid caught binding')
            locals.set(a, { mutable: false, value: incoming.value })
            record(['catch-number', id, a, incoming.value])
            try { return evaluate(c) } finally { locals.delete(a) }
          }
        case 'finally-normal':
        case 'finally-return': {
          let pending, cleanup
          try { pending = returnCompletion(evaluate(a)) } catch (completion) {
            if (!matches(completion, 'number') && !matches(completion, 'reference')) throw completion
            pending = completion
          }
          record(['enter-finally', id, pending])
          try {
            const value = evaluate(b)
            cleanup = op === 'finally-return' ? returnCompletion(value) : normalCompletion()
            record(op === 'finally-return' ? ['return-finally', id, value] : ['normal-finally', id])
          } catch (completion) {
            if (!matches(completion, 'number') && !matches(completion, 'reference')) throw completion
            cleanup = completion
          }
          const final = completeFinally(pending, cleanup)
          if (final.kind === 'throw') throw final
          return final.value
        }
        case 'observe-value': {
          const value = evaluate(a)
          record(['observe', id, value])
          owned?.onObserve?.(value)
          return value
        }
        case 'loop-control': return controlCompletion(a)
        case 'local-function-capture-recovery':
        case 'local-function-capture-tdz':
        case 'local-function-live': {
          const cell = { mutable: true, uninitialized: true }
          const callable = { capture: cell, body: ['bounded-ordinary-leaf', d, ...(e ? [true] : [])] }
          locals.set(a, { callable })
          locals.set(b, cell)
          try {
            record(['instantiate-local-function', id, a])
            const run = () => {
              const closure = locals.get(a).callable
              return invoke(id + '#' + a, closure.body, closure.capture.value ?? 0, { name: b, cell: closure.capture })
            }
            if (op === 'local-function-capture-tdz') return run()
            let first
            if (op === 'local-function-capture-recovery') {
              first = 0
              try { first = run() } catch (completion) {
                if (!matches(completion, 'reference')) throw completion
                record(['catch-captured-reference-error', id, b])
                record(['observe', id, frame.formals[0]])
              }
            }
            cell.value = frame.formals[0]
            cell.uninitialized = false
            record(['initialize-local', id, b, cell.value])
            if (op !== 'local-function-capture-recovery') first = run()
            writeLocal(b, ['add', ['argument'], ['number', c]])
            const sum = first + run()
            if (!Number.isSafeInteger(sum)) throw Error('Bounded live call result overflow')
            return sum
          } finally {
            locals.delete(a)
            locals.delete(b)
          }
        }
        case 'local-function-hoist': {
          const cell = a === 'function' ? { activation: frame, body: ['bounded-ordinary-leaf', c, ...(d ? [true] : [])] } : null
          locals.set(b, { callable: cell, uninitialized: a === 'const' })
          try {
            if (!cell) {
              record(['throw-local-call-reference-error', id, b])
              throw abrupt('reference', undefined, { kind: 'local-function-declaration', binding: b })
            }
            record(['instantiate-local-function', id, b])
            // The internal call uses the existing bounded ordinary dispatcher;
            // the argument comes only from the captured, initialized frame.
            return invoke(id + '#' + b, cell.body, cell.activation.formals[0])
          } finally {
            locals.delete(b)
          }
        }
        case 'declaration-observation': {
          const cell = { mutable: true, value: undefined, uninitialized: a === 'let' }
          locals.set(b, cell)
          try {
            if (cell.uninitialized) {
              record(['throw-declaration-reference-error', id, b])
              throw abrupt('reference', undefined, { kind: 'block-declaration', binding: b })
            }
            record(['read-hoisted-undefined', id, b])
            const preview = cell.value === undefined ? evaluate(c) : 0
            cell.value = evaluate(d)
            record(['set-hoisted-cell', id, b, { kind: 'undefined' }, cell.value])
            const value = preview + cell.value
            if (!Number.isSafeInteger(value)) throw Error('Bounded declaration result overflow')
            return value
          } finally {
            locals.delete(b)
          }
        }
        case 'iteration-captures': {
          const retained = new Map()
          runCountedLoop({ mode: 'for', counter: a, limit: 2, cap: 2, visit(index, cell) {
            retained.set(b[index], { cell })
            record(['capture-iteration-cell', id, b[index], index])
          } })
          const read = (slot, callee) => {
            const value = retained.get(slot)?.cell.value
            if (!Number.isSafeInteger(value)) throw Error('Invalid bounded captured loop cell')
            record(['read-iteration-cell', id, slot, value])
            return evaluate(['call', callee, ['number', value]])
          }
          const left = read(b[0], c), right = read(b[1], d), value = left + right
          if (!Number.isSafeInteger(value)) throw Error('Bounded iteration result overflow')
          return value
        }
        case 'loop-suffix': {
          const completion = evaluate(a)
          if (completion?.target !== undefined) return completion
          writeLocal(b, c)
          return 0
        }
        case 'for-nested-label':
        case 'for-label': return runCountedLoop({ mode: 'for', counter: a, limit: evaluate(b), cap: c, body: d, target: e,
          ancestor: loopTargets.at(-1) })
        case 'for-count': return runCountedLoop({ mode: 'for', counter: a, limit: evaluate(b), cap: c, body: d })
        case 'do-while-count':
        case 'while-count': return runCountedLoop({ mode: op === 'while-count' ? 'while' : 'do-while', counter: a, cap: b, body: c })
        case 'block': evaluate(a); return evaluate(b)
        case 'let':
        case 'let-mutable':
        case 'let-shadow': {
          const previous = locals.get(a)
          if (Boolean(previous) !== (op === 'let-shadow')) throw Error('Invalid scoped bounded local')

          if (op === 'let-shadow') locals.set(a, { uninitialized: true })
          try {
            const value = evaluate(b)
            locals.set(a, { mutable: op === 'let-mutable', value })
            record(['initialize-local', id, a, value])
            return evaluate(c)
          } finally {
            if (previous) locals.set(a, previous)
            else locals.delete(a)
          }
        }
        case 'bigint': return BigInt(a)
        case 'undefined-value':
        case 'undefined-global': return undefined
        case 'scalar':
        case 'string':
        case 'number': return a
        case 'literal': record(['literal', id, a]); return a
        case 'sequence': record(['observe', id, evaluate(a)]); return evaluate(b)
        case 'add': return addOrdinaryNumbers(evaluate(a), evaluate(b))
        case 'less': return evaluate(a) < evaluate(b)
        case 'strict-scalar-equal': return evaluate(a) === evaluate(b)
        case 'choose': {
          const selected = evaluate(a)
          record(['branch', id, selected])
          return evaluate(selected ? b : c)
        }
        case 'call-spread-rest': {
          const first = evaluate(b)
          if (!Number.isSafeInteger(first) || !frame.raw || frame.actualCount < 1 || frame.actualCount > 3)
            throw Error('Invalid bounded owned spread actuals')
          // The raw owned vector is dense. A tagged explicit undefined is
          // copied as a present actual; missing tail slots are not created.
          const actual = Object.freeze([first, ...frame.raw.slice(1)])
          record(['argument-spread-rest', a, publicActual(actual)])
          return invoke(a, resolveEarlier(a), actual)
        }
        case 'call-rest': {
          const actual = Object.freeze(b.map(node => explicitUndefinedArg(node) ? explicitUndefined : evaluate(node)))
          record(['argument-rest', a, publicActual(actual)])
          return invoke(a, resolveEarlier(a), actual)
        }
        case 'call-tuple': {
          const actual = Object.freeze(b.map(node => omittedParameter(node) ? omittedActual : explicitUndefinedArg(node) ? explicitUndefined : evaluate(node)))
          record(['argument-tuple', a, publicActual(actual)])
          return invoke(a, resolveEarlier(a), actual)
        }
        case 'typed-call': {
          const actual = evaluate(c)
          record(['argument', a, actual])
          const result = invoke(a, resolveEarlier(a), actual)
          if (!(b === 'null' ? result === null : b === 'string' ? boundedScalarString(result) : b === 'undefined' ? result === undefined : b === 'bigint' ? typeof result === 'bigint' : typeof result === 'boolean')) throw Error('Invalid admitted scalar call result')
          return result
        }
        case 'call': {
          const actual = evaluate(b)
          record(['argument', a, actual])
          return invoke(a, resolveEarlier(a), actual)
        }
        default: throw Error('Invalid bounded expression instruction')
      }
    }
    try {
      const result = evaluate(tree)
      const expected = ordinaryResultType(body)
      if (!(expected === 'null' ? result === null : expected === 'boolean' ? typeof result === 'boolean' : expected === 'string' ? boundedScalarString(result) : expected === 'undefined' ? result === undefined : expected === 'bigint' ? typeof result === 'bigint' && boundedBigIntDecimal(String(result)) : Number.isSafeInteger(result)))
        throw Error('Invalid typed ordinary result')
      record(['return', id, result === undefined ? { kind: 'undefined' } : typeof result === 'bigint' ? { kind: 'bigint', value: String(result) } : result])
      return result
    } catch (completion) {
      if (matches(completion, 'number')) record(['unwind-call-frame', id, completion.value])
      throw completion
    } finally {
      if (frames.pop() !== frame) throw Error('Invalid bounded call unwind')
      active.delete(id)
    }
  }
  try { return { result: invoke(id, body, argument), events } } catch (completion) {
    if (!matches(completion, 'number') && !matches(completion, 'reference')) throw completion
    return { completion, events }
  }
}
