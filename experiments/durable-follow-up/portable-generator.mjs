import ts from 'typescript'
import { isDeepStrictEqual, types } from 'node:util'
import { applyEagerOperator } from './portable-operators.mjs'

const planFormat='portable-generator/1'
export const controlFormat='portable-generator-control/1'
const stateFormat='portable-generator-state/1'
const need=(ok)=>{if(!ok)throw Error('Outside the portable generator profile')}
const scalar=(v)=>v===null||typeof v==='boolean'||Number.isSafeInteger(v)&&Math.abs(v)<=1_000_000&&!Object.is(v,-0)
const noValue=Object.freeze({kind:'undefined'})
const exact=(v,keys)=>v && typeof v==='object' && Object.keys(v).sort().join()===keys
const ident=(node,name)=>node && ts.isIdentifier(node) && node.text===name

export function lowerGenerator(source) {
  need(typeof source==='string' && source.length<=1024)
  const file=ts.createSourceFile('generator.mjs',source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)
  const [fn]=file.statements
  need(!file.parseDiagnostics.length && file.statements.length===1)
  return lowerGeneratorFunction(fn,false)
}

function lowerGeneratorFunction(fn,inner) {
  need(ts.isFunctionDeclaration(fn) && fn.asteriskToken && ident(fn.name,inner?'inner':'run') &&
    (inner ? !fn.modifiers?.length : fn.modifiers?.length===1 && fn.modifiers[0].kind===ts.SyntaxKind.ExportKeyword) &&
    !fn.type && !fn.typeParameters && fn.parameters.length===1)
  const [param]=fn.parameters
  need(ident(param.name,'cell') && !param.initializer && !param.type && !param.dotDotDotToken && !param.questionToken &&
    !param.modifiers?.length && fn.body && (fn.body.statements.length===1 || !inner && fn.body.statements.length===2))
  const delegate=fn.body.statements.length===2 ? lowerGeneratorFunction(fn.body.statements[0],true) : null
  const block=fn.body.statements.at(-1)
  need(ts.isTryStatement(block) && [1,2].includes(block.finallyBlock?.statements.length))
  const end=block.finallyBlock.statements.at(-1)
  need(ts.isExpressionStatement(end) && ts.isCallExpression(end.expression) && !end.expression.questionDotToken &&
    !end.expression.typeArguments && ident(end.expression.expression,'observe') &&
    end.expression.arguments.length===1 && ident(end.expression.arguments[0],'cell'))
  let handlerTerms=false
  function expr(n,depth=0){
    need(n && depth<=4)
    if(handlerTerms && ident(n,'error')) return ['error']
    if(ident(n,'cell')) return ['cell']
    if(ts.isParenthesizedExpression(n)) return expr(n.expression,depth+1)
    if(ts.isNumericLiteral(n) && /^(0|[1-9][0-9]{0,5})$/.test(n.getText()))return ['value',Number(n.text)]
    if(n.kind===ts.SyntaxKind.NullKeyword)return ['value',null]
    if(n.kind===ts.SyntaxKind.TrueKeyword||n.kind===ts.SyntaxKind.FalseKeyword)return ['value',n.kind===ts.SyntaxKind.TrueKeyword]
    need(ts.isBinaryExpression(n) && n.operatorToken.kind===ts.SyntaxKind.PlusToken)
    return ['+',expr(n.left,depth+1),expr(n.right,depth+1)]
  }
  let cleanup
  if(block.finallyBlock.statements.length===2){
    const [stmt]=block.finallyBlock.statements
    need(ts.isExpressionStatement(stmt))
    let root=stmt.expression, stores=false
    if(ts.isBinaryExpression(root)){
      need(root.operatorToken.kind===ts.SyntaxKind.EqualsToken && ident(root.left,'cell'))
      stores=true;root=root.right
    }
    need(ts.isYieldExpression(root) && !root.asteriskToken)
    cleanup=['yield',expr(root.expression),stores]
  }
  function compile(statements, isHandler=false){
    need(statements.length>=(isHandler?1:2) && statements.length<=4)
    handlerTerms=isHandler
    return statements.map((stmt,index)=>{
    if(index===statements.length-1){need(ts.isReturnStatement(stmt));return ['return',expr(stmt.expression)]}
    need(ts.isExpressionStatement(stmt))
    let root=stmt.expression, stores=false
    if(ts.isBinaryExpression(root)){
      need(root.operatorToken.kind===ts.SyntaxKind.EqualsToken && ident(root.left,'cell'))
      stores=true
      root=root.right
    }
    need(ts.isYieldExpression(root))
    if(root.asteriskToken){
      const call=root.expression
      need(delegate && !isHandler && call && ts.isCallExpression(call) && !call.questionDotToken &&
        !call.typeArguments && ident(call.expression,'inner') && call.arguments.length===1)
      return ['delegate',expr(call.arguments[0]),stores]
    }
    return ['yield',expr(root.expression),stores]
    })
  }
  const code=compile(block.tryBlock.statements)
  const caught=block.catchClause?.variableDeclaration
  if(block.catchClause)need(caught && ident(caught.name,'error') && !caught.initializer && !caught.type && !caught.exclamationToken)
  const plan={format:planFormat,code,...(delegate?{delegate}:{}),...(cleanup?{cleanup}:{}),...(caught?{handler:compile(block.catchClause.block.statements,true)}:{})}
  admit(plan)
  return plan
}

function admit(plan,inner=false) {
  const keys=['code','format']
  for(const key of ['cleanup','delegate','handler']) if(plan&&Object.hasOwn(plan,key))keys.push(key)
  need(exact(plan,keys.sort().join())&&plan.format===planFormat&&(!inner||!Object.hasOwn(plan,'delegate')))
  if(Object.hasOwn(plan,'delegate'))admit(plan.delegate,true)
  let delegates=0
  function term(n,depth=0,isHandler=false){
    need(Array.isArray(n)&&depth<=4)
    if(n[0]==='cell'||isHandler&&n[0]==='error')need(n.length===1)
    else if(n[0]==='value')need(n.length===2 && scalar(n[1]))
    else {need(n[0]==='+'&&n.length===3);term(n[1],depth+1,isHandler);term(n[2],depth+1,isHandler)}
  }
  function rows(code,isHandler=false){
    need(Array.isArray(code)&&code.length>=(isHandler?1:2)&&code.length<=4)
    for(const [index,row] of code.entries()){
      need(Array.isArray(row))
      if(index===code.length-1)need(row[0]==='return'&&row.length===2)
    else need((row[0]==='yield'||row[0]==='delegate'&&!isHandler&&plan.delegate&&++delegates===1)&&
      row.length===3&&typeof row[2]==='boolean')
      term(row[1],0,isHandler)
    }
  }
  if(Object.hasOwn(plan,'cleanup')){
    const row=plan.cleanup
    need(Array.isArray(row) && row.length===3 && row[0]==='yield' && typeof row[2]==='boolean')
    term(row[1])
  }
  rows(plan.code)
  need(delegates===(plan.delegate?1:0))
  if(Object.hasOwn(plan,'handler'))rows(plan.handler,true)
}
function admitControl(record,expectedStep) {
  need(record && typeof record==='object' && !types.isProxy(record) &&
    (Object.getPrototypeOf(record)===Object.prototype || Object.getPrototypeOf(record)===null))
  const fields=Object.getOwnPropertyDescriptors(record)
  const names=['format','kind','step','value']
  need(Reflect.ownKeys(fields).length===names.length && names.every(k=>Object.hasOwn(fields,k)&&Object.hasOwn(fields[k],'value')&&fields[k].enumerable))
  const [format,kind,step,value]=names.map(k=>fields[k].value)
  need(format===controlFormat && ['next','return','throw'].includes(kind)&&step===expectedStep&&scalar(value))
  return Object.freeze({format,kind,step,value})
}

const pin=(plan)=>JSON.stringify([plan.format,plan.code,...(Object.hasOwn(plan,'handler')?[plan.handler]:[]),...(Object.hasOwn(plan,'cleanup')?[{cleanup:plan.cleanup}]:[]),...(Object.hasOwn(plan,'delegate')?[{delegate:pin(plan.delegate)}]:[])])
const initial=(plan,input)=>({format:stateFormat,plan:pin(plan),input,frame:{pc:0,cell:input,status:'start'},journal:[],observations:[]})
export function startGenerator(plan,input){
  admit(plan);need(scalar(input));return initial(plan,input)
}
function transition(plan,state,control){
  const frame=state.frame
  const done=(value)=>({done:true,value})
  const raised=(value)=>({done:true,throw:value})
  if(frame.status==='done')return control.kind==='throw'?raised(control.value):done(control.kind==='return'?control.value:noValue)
  state.journal.push(control)
  const terminal=(value,abrupt)=>{frame.status='done';return abrupt?raised(value):done(value)}
  if(frame.status==='cleanupYield'){
    const pending=frame.pending
    delete frame.pending
    if(control.kind!=='next') return terminal(control.value,control.kind==='throw')
    if(plan.cleanup[2])frame.cell=control.value
    state.observations.push(frame.cell)
    return terminal(pending.value,pending.abrupt)
  }
  const finish=(value,abrupt=false)=>{
    if(frame.status!=='start' && plan.cleanup){
      frame.pending={value,abrupt}
      frame.status='cleanupYield'
      return {done:false,value:evaluate(plan.cleanup[1])}
    }
    if(frame.status!=='start')state.observations.push(frame.cell)
    return terminal(value,abrupt)
  }
  if(control.kind==='return' && frame.status!=='delegate')return finish(control.value)
  let code=Object.hasOwn(frame,'error')?plan.handler:plan.code
  function enterCatch(value){
    if(frame.status==='start'||Object.hasOwn(frame,'error')||!plan.handler)return false
    frame.error=value
    frame.pc=0
    code=plan.handler
    return true
  }
  if(frame.status==='delegate'){
    const received=forward(control.kind,control.value)
    if(!received.done)return received
    if(Object.hasOwn(received,'throw')){
      if(!enterCatch(received.throw))return finish(received.throw,true)
    } else {
      if(control.kind==='return')return finish(received.value)
      if(code[frame.pc][2])frame.cell=received.value
      frame.pc++
    }
  } else if(control.kind==='throw'){
    if(!enterCatch(control.value))return finish(control.value,true)
  } else if(frame.status==='yield'){
    if(code[frame.pc][2])frame.cell=control.value
    frame.pc++
  }
  function forward(kind,value){
    const inner=frame.delegate
    const before=inner.observations.length
    const result=transition(plan.delegate,inner,Object.freeze({format:controlFormat,kind,step:inner.journal.length,value}))
    state.observations.push(...inner.observations.slice(before))
    if(result.done)delete frame.delegate
    return result
  }
  function evaluate([op,arg,right]){
    if(op==='cell')return frame.cell
    if(op==='error')return frame.error
    if(op==='value')return arg
    const value=applyEagerOperator('+',evaluate(arg),evaluate(right),need)
    need(scalar(value))
    return value
  }
  const [op,term]=code[frame.pc]
  const value=evaluate(term)
  if(op==='delegate'){
    frame.delegate=initial(plan.delegate,value)
    frame.status='delegate'
    return forward('next',null)
  }
  frame.status='yield'
  return op==='yield'?{done:false,value}:finish(value)
}
export function stepGenerator(plan,snapshot,control){
  admit(plan)
  need(exact(snapshot,'format,frame,input,journal,observations,plan')&&snapshot.format===stateFormat&&
    snapshot.plan===pin(plan)&&scalar(snapshot.input)&&Array.isArray(snapshot.journal)&&snapshot.journal.length<=16)
  const state=initial(plan,snapshot.input)
  for(const prior of snapshot.journal){
    need(state.frame.status!=='done')
    transition(plan,state,admitControl(prior,state.journal.length))
  }
  need(isDeepStrictEqual(state,snapshot))
  return {result:transition(plan,state,admitControl(control,state.journal.length)),state}
}
