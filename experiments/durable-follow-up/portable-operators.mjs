import { scalarIdentity } from './portable-scalar-identity.mjs'

// Pure language operator transitions; each evaluator owns operand order,
// short-circuiting and its runtime limits. No user-selectable host coercion.
const arithmetic = new Set(['+', '-', '*', '/', '%', '===', '!==', '<', '<=', '>', '>='])
export const isEagerOperator = (op) => arithmetic.has(op)
const scalar = (value) => value === null || ['undefined', 'boolean', 'number', 'string'].includes(typeof value)

export function applyEagerOperator(op, x, y, need) {
  need(isEagerOperator(op) && (op === '===' || op === '!==' || scalar(x) && scalar(y)))
  switch (op) {
    case '+': return x + y
    case '-': return x - y
    case '*': return x * y
    case '/': return x / y
    case '%': return x % y
    case '===': return scalarIdentity('strict',x,y)
    case '!==': return !scalarIdentity('strict',x,y)
    case '<': return x < y
    case '<=': return x <= y
    case '>': return x > y
    case '>=': return x >= y
  }
}

export const skipLazyRight = (op, value) => op === '??' ? value !== null && value !== undefined :
  op === '&&' ? !value : Boolean(value)
