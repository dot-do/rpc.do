import { closureNumber } from './closure-transition.mjs'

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
export const isBoundedOrdinaryBody = b => isBoundedOrdinaryLeaf(b) || isBoundedOrdinaryCaller(b) || isBoundedOrdinaryPair(b) || isBoundedOrdinaryChoice(b)
export const boundedNumericCallable = kind => ['bounded-recursion', 'bounded-ordinary-leaf', 'bounded-ordinary-caller', 'bounded-ordinary-pair', 'bounded-ordinary-choice'].includes(kind)
export const ordinaryCallees = body => isBoundedOrdinaryPair(body) ? [body[1], body[3]] :
  isBoundedOrdinaryChoice(body) ? [body[2], body[4]] : isBoundedOrdinaryCaller(body) ? [body[1]] : []

export const ordinaryCallDepth = (body, earlierDepths = []) => isBoundedOrdinaryLeaf(body) ? 1 :
  isBoundedOrdinaryBody(body) && earlierDepths.length === ordinaryCallees(body).length &&
  earlierDepths.every(d => Number.isInteger(d) && d > 0 && d < 4) ? 1 + Math.max(...earlierDepths) : null

export function ordinaryCallBudget(body, earlierBudgets = []) {
  if (!isBoundedOrdinaryBody(body) || earlierBudgets.length !== ordinaryCallees(body).length ||
      !earlierBudgets.every(n => Number.isInteger(n) && n > 0 && n < 15)) return null
  const budget = 1 + (isBoundedOrdinaryChoice(body) ? Math.max(...earlierBudgets) : earlierBudgets.reduce((a, b) => a + b, 0))
  return budget <= 15 ? budget : null
}

export function runBoundedOrdinaryCall(id, body, resolveEarlier, argument, derivedBudget) {
  if (!boundedRecursiveArgument(argument) || !Number.isInteger(derivedBudget) || derivedBudget < 1 || derivedBudget > 15)
    throw Error('Invalid bounded ordinary call')
  const stack = callStack(), events = [], active = new Set()
  const evaluateLiteral = ({ id, literal, operandEffect }) => {
    if (operandEffect !== undefined) events.push(['observe', id, operandEffect])
    events.push(['literal', id, literal])
    return literal
  }
  let work = { id, body, argument }, result, fuel = derivedBudget
  function enterChild(id, argument) {
    events.push(['argument', id, argument])
    return { id, argument, body: resolveEarlier(id) }
  }
  while (true) {
    if (work) {
      const { id, body, argument } = work
      if (!fuel-- || active.has(id) || !isBoundedOrdinaryBody(body)) throw Error('Invalid bounded ordinary call graph')
      active.add(id)
      events.push(['enter', id, argument])
      if (isBoundedOrdinaryLeaf(body)) {
        if (body[2] === true) events.push(['observe', id, argument])
        result = argument + body[1]
        events.push(['return', id, result])
        active.delete(id)
        work = null
      } else if (isBoundedOrdinaryChoice(body)) {
        const [, threshold, whenTrue, yesAdjustment, whenFalse, noAdjustment] = body
        const select = argument < threshold
        const target = select ? whenTrue : whenFalse
        events.push(['branch', id, select])
        stack.push({ id, pass: true })
        work = enterChild(target, argument + (select ? yesAdjustment : noAdjustment))
      } else if (isBoundedOrdinaryPair(body)) {
        const [, left, leftAdjustment, right, rightAdjustment] = body
        stack.push({ id, right, argument, rightAdjustment })
        work = enterChild(left, argument + leftAdjustment)
      } else {
        const [, callee, adjustment, literal, order, operandEffect, argumentEffect] = body
        const frame = { id, literal, operandEffect }
        if (order === 'before') frame.left = evaluateLiteral(frame)
        if (argumentEffect !== undefined) events.push(['observe', id, argumentEffect])
        stack.push(frame)
        work = enterChild(callee, argument + adjustment)
      }
    } else {
      if (!stack.length) return { result, events }
      const frame = stack.pop()
      if (frame.right !== undefined && frame.left === undefined) {
        stack.push({ ...frame, left: result })
        work = enterChild(frame.right, frame.argument + frame.rightAdjustment)
        continue
      }
      if (!frame.pass) result = frame.left === undefined ? result + evaluateLiteral(frame) : frame.left + result
      events.push(['return', frame.id, result])
      active.delete(frame.id)
    }
  }
}
