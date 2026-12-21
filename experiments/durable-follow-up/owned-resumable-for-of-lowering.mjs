import { boundedThrowSymbolDescription } from './owned-symbol-completion.mjs'
import { encodeCompletionPrimitive } from './owned-completion-value.mjs'
import { validOwnedErrorDescriptor } from './owned-error-value.mjs'
import { asyncFromSyncGraphFormat, asyncIteratorGraphFormat } from './owned-async-iterator.mjs'
import { lowerOwnedAsyncPulse } from './owned-async-generator-lowering.mjs'
import { lowerOwnedIterator } from './owned-iterator-lowering.mjs'
import { ownedRecordName } from './owned-record.mjs'
import { resumableIteratorGraphFormat } from './owned-resumable-custom-iterator.mjs'
import ts from 'typescript'
import { loopUnionCatchGraphFormat, loopSymbolCatchGraphFormat, loopRecordCatchGraphFormat, loopGroundCatchGraphFormat, loopSpecialCatchGraphFormat, loopExactCatchGraphFormat, loopMixedCatchGraphFormat, loopOwnedErrorGraphFormat, loopAwaitCatchFinallyGraphFormat, loopCatchFinallyGraphFormat, loopDoubleAwaitFinallyGraphFormat, loopNestedFinallyGraphFormat, loopAwaitFinallyGraphFormat, loopFinallyGraphFormat, loopGraphFormat } from './owned-resumable-for-of.mjs'
const check=ok=>{if(!ok)throw Error('Invalid bounded owned async for-of')}
const ident=(n,text)=>n&&ts.isIdentifier(n)&&(text===undefined||n.text===text)
const name=n=>{check(ident(n));return n.text}
const number=n=>{check(n&&ts.isNumericLiteral(n)&&Number.isSafeInteger(Number(n.text))&&Number(n.text)>=0&&Number(n.text)<=9999);return Number(n.text)}
const ungroup=n=>ts.isParenthesizedExpression(n)?ungroup(n.expression):n
const observe=e=>ts.isCallExpression(e)&&!e.questionDotToken&&!e.typeArguments&&ident(e.expression,'observe')&&e.arguments.length===1

export function compileOwnedResumableForOf(sources,entry,boundIntrinsic,custom=false,ownedErrors=false,mixed=false,exact=false){
  const union=exact==='union',withRecords=union||exact==='record',withSymbols=union||exact==='symbol'
  const fromSync=custom==='async-from-sync'
  const asyncIterator=fromSync||custom==='async'
  const source=sources[entry]
  check(Object.keys(sources).length===1&&typeof source==='string'&&source.length<=3072)
  const file=ts.createSourceFile(entry,source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)
  check(!file.parseDiagnostics.length&&file.statements.length<=12)
  const steps=[],bindings=[],arrays=new Map(),errorCells=new Set(),recordCells=new Set(),symbolCells=new Set(),symbolTables=new Set()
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
      if(withSymbols&&ts.isCallExpression(n)&&ident(n.expression,'Symbol')){
        const [label]=n.arguments
        check(!stmt.modifiers&&!n.questionDotToken&&!n.typeArguments?.length&&n.arguments.length===1&&ts.isStringLiteral(label)&&boundedThrowSymbolDescription(label.text))
        symbolCells.add(cell)
        steps.push(['owned-loop-symbol-def',cell,label.text])
      }else if(withSymbols&&ts.isObjectLiteralExpression(n)&&(!union||n.properties.some(field=>field.name&&ts.isComputedPropertyName(field.name)))){
        check(!stmt.modifiers&&n.properties.length===2)
        const slots=n.properties.map(field=>{
          check(ts.isPropertyAssignment(field)&&ts.isComputedPropertyName(field.name)&&ident(field.name.expression)&&symbolCells.has(field.name.expression.text))
          return [field.name.expression.text,number(field.initializer)]
        })
        symbolTables.add(cell)
        steps.push(['owned-loop-symbol-table',cell,slots])
      }else if(withRecords&&ts.isObjectLiteralExpression(n)){
        const [field]=n.properties
        check(!stmt.modifiers&&n.properties.length===1&&ts.isPropertyAssignment(field)&&ident(field.name,'value')&&!recordCells.has(cell))
        recordCells.add(cell)
        steps.push(['owned-loop-record-def',cell,number(field.initializer)])
      }else if(ownedErrors&&ts.isNewExpression(n)){
        check(ts.isIdentifier(n.expression)&&n.arguments?.length===2&&!n.typeArguments)
        const [message,opts]=n.arguments
        check(ts.isStringLiteral(message)&&ts.isObjectLiteralExpression(opts)&&opts.properties.length===1)
        const [cause]=opts.properties
        check(ts.isPropertyAssignment(cause)&&ident(cause.name,'cause'))
        const descriptor=[n.expression.text,message.text,number(cause.initializer)]
        check(validOwnedErrorDescriptor(descriptor)&&!stmt.modifiers&&!errorCells.has(cell))
        errorCells.add(cell)
        steps.push(['owned-loop-error-def',cell,descriptor])
      }else if(ts.isArrayLiteralExpression(n)){
        arrays.set(cell,n.elements.length)
        steps.push(['owned-array-def',cell,n.elements.map(v=>['number',number(v)])])
      }else steps.push(['owned-loop-array-read',cell,...member(n)])
    }else if(ts.isForOfStatement(stmt)){
      check(!!stmt.awaitModifier===asyncIterator&&isConst(stmt.initializer)&&!stmt.initializer.declarations[0].initializer&&ts.isBlock(stmt.statement))
      const local=name(stmt.initializer.declarations[0].name), array=name(stmt.expression)
      check(arrays.has(array)&&local!==array&&!['Promise','observe',...(ownedErrors?['Error','TypeError']:[]),...(mixed?['undefined']:[]),...(exact?['Object']:[]),...(['special','ground','record','symbol','union','symbol'].includes(exact)?['NaN','Infinity']:[]),...(withSymbols?['Symbol']:[])].includes(local)&&!errorCells.has(local)&&!recordCells.has(local)&&!symbolCells.has(local)&&!symbolTables.has(local))
      const primitive=n=>{
        const node=ungroup(n)
        if(!mixed)return undefined
        if(['ground','record','symbol','union'].includes(exact)){
          if(ts.isStringLiteral(node))return encodeCompletionPrimitive(node.text,exact)
          const bigintNode=ts.isPrefixUnaryExpression(node)&&node.operator===ts.SyntaxKind.MinusToken?ungroup(node.operand):node
          if(ts.isBigIntLiteral(bigintNode)){
            const digits=bigintNode.getText(file)
            check(/^(0|[1-9][0-9]{0,47})n$/.test(digits))
            return encodeCompletionPrimitive(BigInt((node===bigintNode?'':'-')+digits.slice(0,-1)),exact)
          }
        }
        if(['special','ground','record','symbol','union'].includes(exact)){
          if(ident(node,'NaN'))return encodeCompletionPrimitive(NaN,exact)
          if(ident(node,'Infinity'))return encodeCompletionPrimitive(Infinity,exact)
          if(ts.isPrefixUnaryExpression(node)&&node.operator===ts.SyntaxKind.MinusToken&&ident(ungroup(node.operand),'Infinity'))
            return encodeCompletionPrimitive(-Infinity,exact)
        }
        if(exact&&ts.isPrefixUnaryExpression(node)&&node.operator===ts.SyntaxKind.MinusToken&&
          ts.isNumericLiteral(node.operand)&&Number(node.operand.text)===0)return encodeCompletionPrimitive(-0,true)
        if(ident(node,'undefined')||ts.isVoidExpression(node)&&ts.isNumericLiteral(node.expression)&&Number(node.expression.text)===0)
          return encodeCompletionPrimitive(undefined)
        if(node.kind===ts.SyntaxKind.NullKeyword)return encodeCompletionPrimitive(null)
        if(node.kind===ts.SyntaxKind.TrueKeyword||node.kind===ts.SyntaxKind.FalseKeyword)
          return encodeCompletionPrimitive(node.kind===ts.SyntaxKind.TrueKeyword)
        if(ts.isNumericLiteral(node))return encodeCompletionPrimitive(number(node))
      }
      const operand=(n,catchName)=>{
        n=ungroup(n)
        if(withSymbols&&catchName&&ts.isElementAccessExpression(n)&&!n.questionDotToken&&ident(n.expression)&&
          symbolTables.has(n.expression.text)&&ident(n.argumentExpression,catchName))return ['catch-symbol-field',n.expression.text]
        if(withSymbols&&catchName&&ident(n)&&symbolCells.has(n.text))return ['owned-throw-symbol-ref',n.text]
        return catchName&&ident(n,catchName)?['catch-value']:ident(n,local)?['iteration-value']:
        ownedErrors&&catchName&&ts.isPropertyAccessExpression(n)&&!n.questionDotToken&&ident(ungroup(n.expression),catchName)?
          withRecords&&n.name.text==='value'?['catch-record-field']:['catch-error-field',n.name.text]:
        withRecords&&catchName&&ident(n)&&recordCells.has(n.text)?['owned-throw-record-ref',n.text]:ownedErrors&&catchName&&ident(n)&&errorCells.has(n.text)?
          ['owned-error-ref',n.text]:catchName&&!ts.isNumericLiteral(n)&&primitive(n)||['number',number(n)]
      }
      const intrinsic=n=>{
        if(ownedErrors&&ts.isCallExpression(n)&&!n.questionDotToken&&!n.typeArguments?.length&&n.arguments.length===1&&
          ts.isPropertyAccessExpression(n.expression)&&!n.expression.questionDotToken&&ident(n.expression.expression,'Promise')&&
          ident(n.expression.name,'reject')&&ident(n.arguments[0])&&errorCells.has(n.arguments[0].text))
          return [false,['owned-error-ref',n.arguments[0].text]]
        if(mixed&&ts.isCallExpression(n)&&!n.questionDotToken&&!n.typeArguments?.length&&n.arguments.length===1&&
          ts.isPropertyAccessExpression(n.expression)&&!n.expression.questionDotToken&&ident(n.expression.expression,'Promise')&&ident(n.expression.name,'reject')){
          if(withSymbols&&ident(n.arguments[0])&&symbolCells.has(n.arguments[0].text))return [false,['owned-throw-symbol-ref',n.arguments[0].text]]
          if(withRecords&&ident(n.arguments[0])&&recordCells.has(n.arguments[0].text))return [false,['owned-throw-record-ref',n.arguments[0].text]]
          const payload=primitive(n.arguments[0])
          if(payload)return [false,payload]
        }
        return boundIntrinsic(n)
      }
      const comparison=(n,catchName)=>{
        n=ungroup(n)
        check(ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.EqualsEqualsEqualsToken)
        return [operand(n.left,catchName),operand(n.right,catchName)]
      }
      const block=(body,depth=0,catchName)=>{
        check(depth<=2)
        return [...body].map(st=>{
          if(ts.isIfStatement(st)){
            const call=ungroup(st.expression)
            const same=exact&&catchName&&ts.isCallExpression(call)&&!call.questionDotToken&&!call.typeArguments?.length&&
              ts.isPropertyAccessExpression(call.expression)&&!call.expression.questionDotToken&&ident(call.expression.expression,'Object')&&
              ident(call.expression.name,'is')&&call.arguments.length===2
            const [a,b]=same?call.arguments.map(n=>operand(n,catchName)):comparison(st.expression,catchName)
            const nested=child=>child?block(ts.isBlock(child)?child.statements:[child],depth+1,catchName):[]
            return [same?'if-same':'if-equal',a,b,nested(st.thenStatement),nested(st.elseStatement)]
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
            const lowerAwait=(arg,level=0)=>{
              arg=ungroup(arg)
              if(!ts.isConditionalExpression(arg))return intrinsic(arg)
              check(level<(union&&!catchName?2:1))
              const [a,b]=comparison(arg.condition,catchName)
              check(['iteration-value','catch-value'].includes(a[0])&&b[0]==='number')
              return [a[0]==='catch-value'?'if-catch-equal':'if-iteration-equal',b[1],lowerAwait(arg.whenTrue,level+1),lowerAwait(arg.whenFalse,level+1)]
            }
            return ['await',lowerAwait(expr.expression)]
          }
          check(ts.isBinaryExpression(expr)&&expr.operatorToken.kind===ts.SyntaxKind.EqualsToken)
          if(custom){
            check(output&&ident(expr.left,output))
            return ['write-scalar',output,operand(expr.right,catchName)]
          }
          if(withRecords&&catchName&&ts.isPropertyAccessExpression(expr.left)&&!expr.left.questionDotToken&&
            ident(expr.left.expression)&&recordCells.has(expr.left.expression.text)&&ident(expr.left.name,'value'))
            return ['set',expr.left.expression.text,'value',['number',number(expr.right)]]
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
          check(awaitCleanup&&bound!==array&&bound!==local&&!['Promise','observe',...(ownedErrors?['Error','TypeError']:[]),...(mixed?['undefined']:[]),...(exact?['Object']:[]),...(['special','ground','record','symbol','union','symbol'].includes(exact)?['NaN','Infinity']:[]),...(withSymbols?['Symbol']:[])].includes(bound)&&!errorCells.has(bound)&&!recordCells.has(bound)&&!symbolCells.has(bound)&&!symbolTables.has(bound)&&!variable.initializer&&!variable.type)
          hasCatch=true
          const catchBody=block(clause.block.statements,0,bound)
          awaitCatch=catchBody.some(([kind])=>kind==='await')
          steps.push(['owned-array-for-await-body',array,block(protectedBody),arrays.get(array),finalBody,
            arrays.get(array)*(awaitCatch?3:2),null,catchBody,...(ownedErrors?[union?'union-completion':exact==='symbol'?'symbol-completion':exact==='record'?'record-completion':exact==='ground'?'ground-completion':exact==='special'?'special-completion':exact?'exact-completion':mixed?'mixed-completion':'owned-error']:[])])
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
  return {format:union?loopUnionCatchGraphFormat:exact==='symbol'?loopSymbolCatchGraphFormat:exact==='record'?loopRecordCatchGraphFormat:exact==='ground'?loopGroundCatchGraphFormat:exact==='special'?loopSpecialCatchGraphFormat:exact?loopExactCatchGraphFormat:mixed?loopMixedCatchGraphFormat:ownedErrors?loopOwnedErrorGraphFormat:fromSync?asyncFromSyncGraphFormat:asyncIterator?asyncIteratorGraphFormat:custom?resumableIteratorGraphFormat:awaitCatch?loopAwaitCatchFinallyGraphFormat:hasCatch?loopCatchFinallyGraphFormat:awaitInner?loopDoubleAwaitFinallyGraphFormat:nestedCleanup?loopNestedFinallyGraphFormat:awaitCleanup?loopAwaitFinallyGraphFormat:cleanup?loopFinallyGraphFormat:loopGraphFormat,entry,modules:[{url:entry,imports:[],bindings,steps,exports:[],requests:[],namespaceImports:[],effectImports:[]}]}
}
