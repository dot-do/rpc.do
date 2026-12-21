import ts from 'typescript'
import {validOwnedGeneratorPlan} from './owned-generator-iterator.mjs'

const named = (n,text) => n && ts.isIdentifier(n) && n.text === text
const check = ok => { if (!ok) throw Error('Unsupported owned generator source') }

export function lowerOwnedGenerator(fn, binding, direct=false) {
  check(ts.isFunctionDeclaration(fn) && fn.asteriskToken && !fn.modifiers?.length &&
    !fn.typeParameters && !fn.type && fn.parameters.length === 1 && fn.body?.statements.length === 1)
  const param = fn.parameters[0]
  check(!param.dotDotDotToken && !param.initializer && !param.type && !param.questionToken &&
    !param.modifiers?.length && ts.isIdentifier(param.name) && binding(param.name.text))
  const arg = param.name.text, [scope] = fn.body.statements
  check(ts.isTryStatement(scope) && !scope.catchClause && scope.finallyBlock?.statements.length === 1)
  const [cleanup] = scope.finallyBlock.statements
  check(ts.isExpressionStatement(cleanup) && ts.isCallExpression(cleanup.expression) &&
    !cleanup.expression.questionDotToken && !cleanup.expression.typeArguments?.length &&
    named(cleanup.expression.expression,'observe') && cleanup.expression.arguments.length === 1 &&
    named(cleanup.expression.arguments[0],arg))
  const expr = (n,d=0) => {
    check(n && d<=4)
    if (named(n,arg)) return ['cell']
    if (ts.isParenthesizedExpression(n)) return expr(n.expression,d+1)
    if (ts.isNumericLiteral(n) && /^(0|[1-9][0-9]{0,2})$/.test(n.getText())) return ['value',Number(n.text)]
    check(ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken)
    return ['+',expr(n.left,d+1),expr(n.right,d+1)]
  }
  const code = scope.tryBlock.statements
  check(code.length === 3)
  const plan = {format:direct?'portable-generator/2':'portable-generator/1',code:code.map((s,i)=>{
    if (i===2) { check(ts.isReturnStatement(s)); return ['return',expr(s.expression)] }
    check(ts.isExpressionStatement(s))
    let root = s.expression, store=false
    if (direct && ts.isBinaryExpression(root)) {
      check(root.operatorToken.kind === ts.SyntaxKind.EqualsToken && named(root.left,arg))
      root=root.right
      store=true
    }
    check(ts.isYieldExpression(root) && !root.asteriskToken)
    return ['yield',expr(root.expression),store]
  })}
  check(validOwnedGeneratorPlan(plan,direct))
  return plan
}
