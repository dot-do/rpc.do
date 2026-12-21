import ts from 'typescript'
import { validOwnedIterator } from './owned-iterator.mjs'

const check = (test, why = 'Unsupported owned IteratorRecord source') => { if (!test) throw Error(why) }
const named = (n,text) => n && ts.isIdentifier(n) && n.text === text
const prop = (n,text) => n && !n.questionDotToken && ts.isPropertyAccessExpression(n) && named(n.name,text)
const num = n => n && ts.isNumericLiteral(n) && /^(0|[1-9][0-9]{0,2})$/.test(n.getText())
const method = (n,asynchronous=false) => n && ts.isMethodDeclaration(n) && (asynchronous ? n.modifiers?.length===1&&n.modifiers[0].kind===ts.SyntaxKind.AsyncKeyword : !n.modifiers?.length) && !n.asteriskToken &&
  !n.questionToken && !n.typeParameters && !n.type && n.parameters.length === 0 && n.body
const tag = (n,asynchronous=false) => n && ts.isComputedPropertyName(n) && prop(n.expression,asynchronous?'asyncIterator':'iterator') && named(n.expression.expression,'Symbol')

export function lowerOwnedIterator(node, validBinding, asynchronous=false, fromSync=false) {
  if (!node || !ts.isObjectLiteralExpression(node) || !node.properties.some(m=>tag(m.name,asynchronous))) return null
  const [factory] = node.properties
  check(node.properties.length === 1 && method(factory) && tag(factory.name,asynchronous) && factory.body.statements.length === 2)
  const [declare, ret] = factory.body.statements
  check(ts.isVariableStatement(declare) && !declare.modifiers?.length &&
    (declare.declarationList.flags & ts.NodeFlags.BlockScoped) === ts.NodeFlags.Let && declare.declarationList.declarations.length === 1 &&
    ts.isReturnStatement(ret) && ret.expression && ts.isObjectLiteralExpression(ret.expression))
  const [local] = declare.declarationList.declarations
  check(ts.isIdentifier(local.name) && validBinding(local.name.text) && !local.type && !local.exclamationToken && num(local.initializer))
  const counter = local.name.text, methods = ret.expression.properties
  if(asynchronous||fromSync)check(!['Promise','observe','Symbol','undefined'].includes(counter))
  const next = methods.find(m=>named(m.name,'next')), finish = methods.find(m=>named(m.name,'return'))
  check(methods.length === 2 && method(next,asynchronous) && method(finish,asynchronous))
  const value = n => {
    if (num(n)) return ['number', Number(n.text)]
    if (named(n,counter)) return ['counter']
    check(n && ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken && named(n.left,counter) && num(n.right))
    return ['counter-add',Number(n.right.text)]
  }
  const literalPromise=n=>{
    if(!fromSync||!n||!ts.isCallExpression(n)||n.questionDotToken||n.typeArguments?.length||
      !ts.isPropertyAccessExpression(n.expression)||n.expression.questionDotToken||!named(n.expression.expression,'Promise')||
      !['resolve','reject'].includes(n.expression.name.text)||n.arguments.length!==1)return null
    return [n.expression.name.text==='resolve',value(n.arguments[0])]
  }
  const block = (body, kind, depth = 0) => {
    check(depth <= 2)
    return (ts.isBlock(body) ? body.statements : [body]).map(s => {
      if (ts.isIfStatement(s)) {
        const e = s.expression
        check(ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken)
        return ['if-equal',value(e.left),value(e.right),block(s.thenStatement,kind,depth+1),s.elseStatement ? block(s.elseStatement,kind,depth+1) : null]
      }
      if (ts.isThrowStatement(s)) return ['throw',value(s.expression)]
      if (ts.isReturnStatement(s)) {
        const o = s.expression
        check(o && ts.isObjectLiteralExpression(o))
        if(kind==='return'){
          const [value]=o.properties
          if(o.properties.length===1&&ts.isPropertyAssignment(value)&&named(value.name,'value')){
            const promised=literalPromise(value.initializer)
            if(promised)return ['return-promise',...promised]
          }
          // IteratorClose checks object-ness and does not read result.value.
          // A literal numeric value supports checked TS without a cast.
          check(!o.properties.length||o.properties.length===1&&ts.isPropertyAssignment(value)&&
            named(value.name,'value')&&num(value.initializer))
          return ['return-object']
        }
        const [p,v] = o.properties
        check(p && ts.isPropertyAssignment(p) && named(p.name,'done'))
        if (p.initializer.kind === ts.SyntaxKind.TrueKeyword) { check(o.properties.length===1); return ['done'] }
        check(p.initializer.kind === ts.SyntaxKind.FalseKeyword && o.properties.length===2 && ts.isPropertyAssignment(v) && named(v.name,'value'))
        const promised=literalPromise(v.initializer)
        if(promised)return ['yield-promise',...promised]
        return named(v.initializer,'undefined') ? ['yield'] : ['yield',value(v.initializer)]
      }
      check(ts.isExpressionStatement(s))
      const e = s.expression
      if(asynchronous&&ts.isAwaitExpression(e)){
        const c=e.expression
        check(!depth&&ts.isCallExpression(c)&&!c.questionDotToken&&!c.typeArguments?.length&&
          ts.isPropertyAccessExpression(c.expression)&&!c.expression.questionDotToken&&named(c.expression.expression,'Promise')&&
          ['resolve','reject'].includes(c.expression.name.text)&&c.arguments.length===1&&num(c.arguments[0]))
        return ['intrinsic-await',c.expression.name.text==='resolve',Number(c.arguments[0].text)]
      }
      if (ts.isCallExpression(e) && !e.questionDotToken && !e.typeArguments?.length && named(e.expression,'observe') && e.arguments.length === 1)
        return ['observe',value(e.arguments[0])]
      check(ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.EqualsToken && named(e.left,counter))
      return ['set-counter',value(e.right)]
    })
  }
  const plan = [Number(local.initializer.text),block(next.body,'next'),block(finish.body,'return')]
  check(validOwnedIterator(plan,asynchronous,fromSync))
  return plan
}
