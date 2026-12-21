import ts from 'typescript'
import { cursorGraphFormat } from './owned-resumable-array-cursor.mjs'

const integer=n=>Number.isSafeInteger(n)&&n>=0&&n<=9999
const check=test=>{if(!test)throw Error('Invalid bounded owned array continuation')}

export function compileOwnedArrayContinuation(sources,entry,boundIntrinsic){
  const names=Object.keys(sources), source=sources[entry]
  check(names.length===1&&names[0]===entry&&typeof source==='string'&&source.length<=2048)
  const file=ts.createSourceFile(entry,source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)
  check(!file.parseDiagnostics.length&&file.statements.length<=16)
  const steps=[],bindings=[]
  const name=node=>{check(node&&ts.isIdentifier(node));return node.text}
  const number=node=>{check(node&&ts.isNumericLiteral(node)&&integer(Number(node.text)));return Number(node.text)}
  const call=node=>node&&ts.isCallExpression(node)&&!node.questionDotToken&&!node.typeArguments
  const member=(node,label)=>node&&ts.isPropertyAccessExpression(node)&&!node.questionDotToken&&node.name.text===label
  for(const stmt of file.statements){
    if(ts.isVariableStatement(stmt)){
      const decl=stmt.declarationList
      check((decl.flags&ts.NodeFlags.BlockScoped)===ts.NodeFlags.Const&&decl.declarations.length===1&&
        (!stmt.modifiers||stmt.modifiers.length===1&&stmt.modifiers[0].kind===ts.SyntaxKind.ExportKeyword))
      const {name:id,initializer:n}=decl.declarations[0], cell=name(id)
      check(n)
      bindings.push([cell,false,!!stmt.modifiers])
      if(ts.isArrayLiteralExpression(n))steps.push(['owned-array-def',cell,n.elements.map(x=>['number',number(x)])])
      else if(call(n)&&member(n.expression,'values')&&!n.arguments.length)steps.push(['owned-cursor-open',cell,name(n.expression.expression)])
      else {
        check(member(n,'value')&&call(n.expression)&&member(n.expression.expression,'next')&&!n.expression.arguments.length)
        steps.push(['owned-cursor-next',cell,name(n.expression.expression.expression)])
      }
      continue
    }
    check(ts.isExpressionStatement(stmt))
    const e=stmt.expression
    if(ts.isAwaitExpression(e))steps.push(['promise-await',...boundIntrinsic(e.expression)])
    else if(call(e)&&ts.isIdentifier(e.expression)&&e.expression.text==='observe'&&e.arguments.length===1)
      steps.push(['observe',['binding',name(e.arguments[0])]])
    else{
      check(ts.isBinaryExpression(e)&&e.operatorToken.kind===ts.SyntaxKind.EqualsToken&&
        ts.isElementAccessExpression(e.left)&&!e.left.questionDotToken)
      steps.push(['owned-cursor-set',name(e.left.expression),number(e.left.argumentExpression),['number',number(e.right)]])
    }
  }
  return {format:cursorGraphFormat,entry,modules:[{url:entry,imports:[],bindings,steps,exports:[],requests:[],namespaceImports:[],effectImports:[]}]}
}
