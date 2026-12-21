import { asyncFromSyncGraphFormat, asyncIteratorGraphFormat } from './owned-async-iterator.mjs'
import { lowerOwnedAsyncPulse } from './owned-async-generator-lowering.mjs'
import { lowerOwnedIterator } from './owned-iterator-lowering.mjs'
import { ownedRecordName } from './owned-record.mjs'
import { resumableIteratorGraphFormat } from './owned-resumable-custom-iterator.mjs'
import ts from 'typescript'
import { loopAwaitCatchFinallyGraphFormat, loopCatchFinallyGraphFormat, loopDoubleAwaitFinallyGraphFormat, loopNestedFinallyGraphFormat, loopAwaitFinallyGraphFormat, loopFinallyGraphFormat, loopGraphFormat } from './owned-resumable-for-of.mjs'
const check=ok=>{if(!ok)throw Error('Invalid bounded owned async for-of')}
const ident=(n,text)=>n&&ts.isIdentifier(n)&&(text===undefined||n.text===text)
const name=n=>{check(ident(n));return n.text}
const number=n=>{check(n&&ts.isNumericLiteral(n)&&Number.isSafeInteger(Number(n.text))&&Number(n.text)>=0&&Number(n.text)<=9999);return Number(n.text)}
const ungroup=n=>ts.isParenthesizedExpression(n)?ungroup(n.expression):n
const observe=e=>ts.isCallExpression(e)&&!e.questionDotToken&&!e.typeArguments&&ident(e.expression,'observe')&&e.arguments.length===1

export function compileOwnedResumableForOf(sources,entry,boundIntrinsic,custom=false){
  const fromSync=custom==='async-from-sync'
  const asyncIterator=fromSync||custom==='async'
  const source=sources[entry]
  check(Object.keys(sources).length===1&&typeof source==='string'&&source.length<=3072)
  const file=ts.createSourceFile(entry,source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)
  check(!file.parseDiagnostics.length&&file.statements.length<=12)
  const steps=[],bindings=[],arrays=new Map()
  let output
  let cleanup=false,awaitCleanup=false,nestedCleanup=false,awaitInner=false,hasCatch=false,awaitCatch=false
  const isConst=decl=>ts.isVariableDeclarationList(decl)&&(decl.flags&ts.NodeFlags.BlockScoped)===ts.NodeFlags.Const&&decl.declarations.length===1
  const member=n=>{
    check(n&&ts.isElementAccessExpression(n)&&!n.questionDotToken)
    return [name(n.expression),number(n.argumentExpression)]
  }
  for(const stmt of file.statements){
    if(ts.isVariableStatement(stmt)){
      const decl=stmt.declarationList
      check((isConst(decl)||custom&&(decl.flags&ts.NodeFlags.BlockScoped)===ts.NodeFlags.Let&&decl.declarations.length===1)&&(!stmt.modifiers||stmt.modifiers.length===1&&stmt.modifiers[0].kind===ts.SyntaxKind.ExportKeyword))
      const {name:id,initializer:n}=decl.declarations[0], cell=name(id)
      check(n)
      if(custom){
        const plan=lowerOwnedIterator(n,ownedRecordName,asyncIterator&&!fromSync,fromSync)
        if(plan){
          check(isConst(decl)&&!stmt.modifiers)
          bindings.push([cell,false,false])
          arrays.set(cell,4)
          steps.push([asyncIterator?'owned-async-iterator-def':'owned-iterator-def',cell,plan])
        }else{
          check(!output&&!isConst(decl)&&stmt.modifiers)
          output=cell
          bindings.push([cell,true,true])
          steps.push(['init',cell,['number',number(n)]])
        }
        continue
      }
      bindings.push([cell,false,!!stmt.modifiers])
      if(ts.isArrayLiteralExpression(n)){
        arrays.set(cell,n.elements.length)
        steps.push(['owned-array-def',cell,n.elements.map(v=>['number',number(v)])])
      }else steps.push(['owned-loop-array-read',cell,...member(n)])
    }else if(ts.isForOfStatement(stmt)){
      check(!!stmt.awaitModifier===asyncIterator&&isConst(stmt.initializer)&&!stmt.initializer.declarations[0].initializer&&ts.isBlock(stmt.statement))
      const local=name(stmt.initializer.declarations[0].name), array=name(stmt.expression)
      check(arrays.has(array)&&local!==array&&!['Promise','observe'].includes(local))
      const operand=(n,catchName)=>catchName&&ident(n,catchName)?['catch-value']:ident(n,local)?['iteration-value']:['number',number(n)]
      const comparison=(n,catchName)=>{
        n=ungroup(n)
        check(ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.EqualsEqualsEqualsToken)
        return [operand(n.left,catchName),operand(n.right,catchName)]
      }
      const block=(body,depth=0,catchName)=>{
        check(depth<=2)
        return [...body].map(st=>{
          if(ts.isIfStatement(st)){
            const [a,b]=comparison(st.expression,catchName)
            const nested=child=>child?block(ts.isBlock(child)?child.statements:[child],depth+1,catchName):[]
            return ['if-equal',a,b,nested(st.thenStatement),nested(st.elseStatement)]
          }
          if(ts.isBreakStatement(st)||ts.isContinueStatement(st)){check(!st.label);return [ts.isBreakStatement(st)?'break':'continue']}
          if(ts.isThrowStatement(st)){
            check(asyncIterator||catchName&&!depth)
            const expr=ungroup(st.expression)
            if(ts.isBinaryExpression(expr)&&expr.operatorToken.kind===ts.SyntaxKind.PlusToken&&ident(expr.left,catchName))
              return ['throw',['catch-add',number(expr.right)]]
            return ['throw',operand(expr,catchName)]
          }
          check(ts.isExpressionStatement(st))
          const expr=st.expression
          if(observe(expr))return ['observe',operand(expr.arguments[0],catchName)]
          if(ts.isAwaitExpression(expr)){
            check(!asyncIterator)
            const arg=ungroup(expr.expression)
            if(!ts.isConditionalExpression(arg))return ['await',boundIntrinsic(arg)]
            const [a,b]=comparison(arg.condition,catchName)
            check(['iteration-value','catch-value'].includes(a[0])&&b[0]==='number')
            return ['await',[a[0]==='catch-value'?'if-catch-equal':'if-iteration-equal',b[1],boundIntrinsic(arg.whenTrue),boundIntrinsic(arg.whenFalse)]]
          }
          check(ts.isBinaryExpression(expr)&&expr.operatorToken.kind===ts.SyntaxKind.EqualsToken)
          if(custom){
            check(output&&ident(expr.left,output))
            return ['write-scalar',output,operand(expr.right,catchName)]
          }
          const [owner,index]=member(expr.left)
          return ['set',owner,String(index),operand(expr.right,catchName)]
        })
      }
      const list=stmt.statement.statements
      if(list.length===1&&ts.isTryStatement(list[0])){
        const handler=list[0]
        check(!custom&&handler.finallyBlock)
        cleanup=true
        const finalBody=block(handler.finallyBlock.statements), protectedBody=handler.tryBlock.statements
        awaitCleanup=finalBody.some(([kind])=>kind==='await')
        if(handler.catchClause){
          const clause=handler.catchClause, variable=clause.variableDeclaration
          const bound=name(variable?.name)
          check(awaitCleanup&&bound!==array&&bound!==local&&!['Promise','observe'].includes(bound)&&!variable.initializer&&!variable.type)
          hasCatch=true
          const catchBody=block(clause.block.statements,0,bound)
          awaitCatch=catchBody.some(([kind])=>kind==='await')
          steps.push(['owned-array-for-await-body',array,block(protectedBody),arrays.get(array),finalBody,
            arrays.get(array)*(awaitCatch?3:2),null,catchBody])
        }else if(protectedBody.length===1&&ts.isTryStatement(protectedBody[0])){
          const inner=protectedBody[0]
          check(!inner.catchClause&&inner.finallyBlock&&awaitCleanup)
          nestedCleanup=true
          const innerBody=block(inner.finallyBlock.statements)
          awaitInner=innerBody.some(([kind])=>kind==='await')
          steps.push(['owned-array-for-await-body',array,block(inner.tryBlock.statements),arrays.get(array),finalBody,
            arrays.get(array)*(awaitInner?3:2),innerBody])
        }else steps.push(['owned-array-for-await-body',array,block(protectedBody),arrays.get(array),finalBody,
          ...(awaitCleanup?[arrays.get(array)*2]:[])])
      }else if(asyncIterator)steps.push(['owned-async-iterator-loop',array,block(list)])
      else steps.push([custom?'owned-iterator-for-await-body':'owned-array-for-await-body',array,block(list),arrays.get(array)])
    }else{
      check(ts.isExpressionStatement(stmt))
      const pulse=asyncIterator&&lowerOwnedAsyncPulse(stmt.expression)
      if(pulse){steps.push(['owned-async-pulse',pulse]);continue}
      check(observe(stmt.expression))
      const arg=stmt.expression.arguments[0]
      steps.push(['observe',ident(arg)?['binding',name(arg)]:['number',number(arg)]])
    }
  }
  return {format:fromSync?asyncFromSyncGraphFormat:asyncIterator?asyncIteratorGraphFormat:custom?resumableIteratorGraphFormat:awaitCatch?loopAwaitCatchFinallyGraphFormat:hasCatch?loopCatchFinallyGraphFormat:awaitInner?loopDoubleAwaitFinallyGraphFormat:nestedCleanup?loopNestedFinallyGraphFormat:awaitCleanup?loopAwaitFinallyGraphFormat:cleanup?loopFinallyGraphFormat:loopGraphFormat,entry,modules:[{url:entry,imports:[],bindings,steps,exports:[],requests:[],namespaceImports:[],effectImports:[]}]}
}
