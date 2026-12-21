import { closureNumber } from './closure-transition.mjs'

export const boundedRecursiveArgument = n => closureNumber(n) && n < 4
export const isBoundedRecursiveBody = body => Array.isArray(body) && body.length === 4 &&
  body[0] === 'bounded-recursion' && closureNumber(body[1]) && closureNumber(body[2]) &&
  ['after', 'before'].includes(body[3])

// Evaluate the two admitted operand orders using ordinary call/return frames.
// The decreasing argument proves fuel before any frame is entered.
export function runBoundedRecursiveCall(body, argument) {
  if (!isBoundedRecursiveBody(body) || !boundedRecursiveArgument(argument)) throw Error('Invalid bounded recursive call')
  const [, base, literal, order] = body
  const frames = [], events = []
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
