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
export const boundedNumericCallable = kind => kind === 'bounded-recursion' || kind === 'bounded-ordinary-leaf' || kind === 'bounded-ordinary-caller'

export const ordinaryCallDepth = (body, earlierDepth) => isBoundedOrdinaryLeaf(body) ? 1 :
  isBoundedOrdinaryCaller(body) && Number.isInteger(earlierDepth) && earlierDepth > 0 && earlierDepth < 4 ? earlierDepth + 1 : null

export function runBoundedOrdinaryCall(id, body, resolveEarlier, argument) {
  if (!boundedRecursiveArgument(argument)) throw Error('Invalid bounded ordinary call')
  const stack = callStack(), events = [], visited = new Set()
  const evaluateLiteral = ({ id, literal, operandEffect }) => {
    if (operandEffect !== undefined) events.push(['observe', id, operandEffect])
    events.push(['literal', id, literal])
    return literal
  }
  while (true) {
    if (visited.has(id)) throw Error('Ordinary call graph cycle')
    visited.add(id)
    events.push(['enter', id, argument])
    if (isBoundedOrdinaryLeaf(body)) break
    if (!isBoundedOrdinaryCaller(body)) throw Error('Invalid bounded ordinary body')
    const [, callee, adjustment, literal, order, operandEffect, argumentEffect] = body
    const frame = { id, literal, operandEffect }
    if (order === 'before') frame.left = evaluateLiteral(frame)
    if (argumentEffect !== undefined) events.push(['observe', id, argumentEffect])
    argument += adjustment
    events.push(['argument', callee, argument])
    stack.push(frame)
    id = callee
    body = resolveEarlier(callee)
  }
  if (body[2] === true) events.push(['observe', id, argument])
  let result = argument + body[1]
  events.push(['return', id, result])
  while (stack.length) {
    const frame = stack.pop()
    result = frame.left === undefined ? result + evaluateLiteral(frame) : frame.left + result
    events.push(['return', frame.id, result])
  }
  return { result, events }
}
