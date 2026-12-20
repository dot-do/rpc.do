import ts from 'typescript'
import { isEagerOperator } from './portable-operators.mjs'

// One normalized operator term; operands are lowered by the receiving
// engine into its own representation. This performs no source evaluation.
export function lowerEagerTerm(node, lowerOperand, allows = () => true) {
  if (!ts.isBinaryExpression(node)) return null
  const operator = node.operatorToken.getText()
  if (!isEagerOperator(operator) || !allows(operator)) return null
  const left = lowerOperand(node.left)
  const right = lowerOperand(node.right)
  return { operator, left, right }
}
