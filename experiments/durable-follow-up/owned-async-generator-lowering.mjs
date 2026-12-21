import ts from 'typescript'
import { asyncPulseValues, validOwnedAsyncGenerator } from './owned-async-generator.mjs'

const titled=(n,s)=>n&&ts.isIdentifier(n)&&n.text===s
const property=(n,s)=>n&&ts.isPropertyAccessExpression(n)&&!n.questionDotToken&&titled(n.name,s)
const call=n=>n&&ts.isCallExpression(n)&&!n.questionDotToken&&!n.typeArguments?.length
const integer=n=>n&&ts.isNumericLiteral(n)&&/^(0|[1-9][0-9]{0,2})$/.test(n.getText())
const promise=n=>call(n)&&property(n.expression,'resolve')&&titled(n.expression.expression,'Promise')&&
  n.arguments.length===1&&integer(n.arguments[0])
function check(ok){if(!ok)throw Error('Unsupported owned intrinsic async-generator source')}

export function lowerOwnedAsyncGenerator(fn,binding,completing=false,queued=false){
  check(ts.isFunctionDeclaration(fn)&&fn.asteriskToken&&fn.modifiers?.length===1&&
    fn.modifiers[0].kind===ts.SyntaxKind.AsyncKeyword&&!fn.typeParameters&&!fn.type&&fn.parameters.length===1&&fn.body?.statements.length===1)
  const [param]=fn.parameters,[scope]=fn.body.statements
  check(ts.isIdentifier(param.name)&&binding(param.name.text)&&!param.dotDotDotToken&&!param.initializer&&!param.type&&!param.questionToken)
  const arg=param.name.text
  check(ts.isTryStatement(scope)&&!scope.catchClause&&scope.tryBlock.statements.length===4&&scope.finallyBlock?.statements.length===1)
  const [last]=scope.finallyBlock.statements
  check(ts.isExpressionStatement(last)&&call(last.expression)&&titled(last.expression.expression,'observe')&&
    last.expression.arguments.length===1&&titled(last.expression.arguments[0],arg))
  const expr=(node,depth=0)=>{
    check(node&&depth<=4)
    if(titled(node,arg))return ['cell']
    if(integer(node))return ['value',Number(node.text)]
    check(ts.isBinaryExpression(node)&&node.operatorToken.kind===ts.SyntaxKind.PlusToken)
    return ['+',expr(node.left,depth+1),expr(node.right,depth+1)]
  }
  const code=scope.tryBlock.statements.map((stmt,i)=>{
    if(i===3){check(ts.isReturnStatement(stmt));return ['return',expr(stmt.expression)]}
    check(ts.isExpressionStatement(stmt))
    const e=stmt.expression
    if(i===0){
      check(ts.isBinaryExpression(e)&&e.operatorToken.kind===ts.SyntaxKind.EqualsToken&&titled(e.left,arg)&&
        ts.isAwaitExpression(e.right)&&promise(e.right.expression))
      return ['intrinsic-await',Number(e.right.expression.arguments[0].text)]
    }
    check(ts.isYieldExpression(e)&&!e.asteriskToken)
    return ['yield',expr(e.expression),false]
  })
  const plan={format:queued?'portable-async-generator/4':completing?'portable-async-generator/3':'portable-async-generator/2',code}
  check(validOwnedAsyncGenerator(plan,completing,queued))
  return plan
}

export function lowerOwnedAsyncPulse(n){
  if(!call(n)||!property(n.expression,'then'))return null
  const values=[]
  while(call(n)&&property(n.expression,'then')){
    const [arrow]=n.arguments
    check(n.arguments.length===1&&ts.isArrowFunction(arrow)&&!arrow.modifiers?.length&&arrow.parameters.length===0&&
      !arrow.type&&!arrow.typeParameters&&call(arrow.body)&&titled(arrow.body.expression,'observe')&&
      arrow.body.arguments.length===1&&integer(arrow.body.arguments[0]))
    values.unshift(Number(arrow.body.arguments[0].text))
    check(values.length<=8)
    n=n.expression.expression
  }
  check(promise(n)&&asyncPulseValues(values))
  return values
}
