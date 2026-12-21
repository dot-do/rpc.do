import ts from 'typescript'
import { isDeepStrictEqual, types } from 'node:util'
import { applyEagerOperator } from './portable-operators.mjs'

const planFormat='portable-async-generator/1'
export const intrinsicAsyncGeneratorFormat='portable-async-generator/2'
export const completingAsyncGeneratorFormat='portable-async-generator/3'
export const queuedIntrinsicAsyncGeneratorFormat='portable-async-generator/4'
const stateFormat='portable-async-generator-state/1'
const stateFormatFor=plan=>plan.format===queuedIntrinsicAsyncGeneratorFormat?'portable-async-generator-state/4':plan.format===completingAsyncGeneratorFormat?'portable-async-generator-state/3':
  plan.format===intrinsicAsyncGeneratorFormat?'portable-async-generator-state/2':stateFormat
export const eventFormat='portable-async-generator-event/1'
const need=(ok)=>{if(!ok)throw Error('Outside the portable async-generator profile')}
const exact=(v,keys)=>v && typeof v==='object'&&Object.keys(v).sort().join()===keys
const integer=(v)=>Number.isSafeInteger(v)&&Math.abs(v)<=1_000_000&&!Object.is(v,-0)
const label=(v)=>typeof v==='string'&&/^[a-z][a-z0-9-]{0,15}$/.test(v)
const ident=(n,name)=>n&&ts.isIdentifier(n)&&n.text===name
const noValue=Object.freeze({kind:'undefined'})

export function lowerAsyncGenerator(source){
  need(typeof source==='string'&&source.length<=512)
  const file=ts.createSourceFile('async-generator.mjs',source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)
  const [fn]=file.statements
  need(!file.parseDiagnostics.length&&file.statements.length===1&&ts.isFunctionDeclaration(fn)&&ident(fn.name,'run')&&
    fn.asteriskToken&&!fn.type&&!fn.typeParameters&&fn.modifiers?.map(m=>m.kind).join()===
      [ts.SyntaxKind.ExportKeyword,ts.SyntaxKind.AsyncKeyword].join()&&fn.parameters.length===1&&fn.body?.statements.length===1)
  const [parameter]=fn.parameters
  need(ident(parameter.name,'cell')&&!parameter.initializer&&!parameter.type&&!parameter.dotDotDotToken&&!parameter.questionToken)
  const [body]=fn.body.statements
  need(ts.isTryStatement(body)&&body.finallyBlock?.statements.length===1)
  const [cleanup]=body.finallyBlock.statements
  need(ts.isExpressionStatement(cleanup)&&ts.isCallExpression(cleanup.expression)&&!cleanup.expression.questionDotToken&&
    !cleanup.expression.typeArguments&&ident(cleanup.expression.expression,'observe')&&
    cleanup.expression.arguments.length===1&&ident(cleanup.expression.arguments[0],'cell'))
  let handlerTerms=false
  function expression(node,depth=0){
    need(node&&depth<=4)
    if(handlerTerms&&ident(node,'error'))return ['error']
    if(ident(node,'cell'))return ['cell']
    if(ts.isParenthesizedExpression(node))return expression(node.expression,depth+1)
    if(ts.isNumericLiteral(node)&&/^(0|[1-9][0-9]{0,5})$/.test(node.getText()))return ['value',Number(node.text)]
    need(ts.isBinaryExpression(node)&&node.operatorToken.kind===ts.SyntaxKind.PlusToken)
    return ['+',expression(node.left,depth+1),expression(node.right,depth+1)]
  }
  function compile(statements,isHandler=false){
    handlerTerms=isHandler
    return statements.map((stmt,index)=>{

    if(index===statements.length-1){
      need(ts.isReturnStatement(stmt))
      return ['return',expression(stmt.expression)]
    }
    need(ts.isExpressionStatement(stmt))
    let root=stmt.expression,store=false
    if(ts.isBinaryExpression(root)){
      need(root.operatorToken.kind===ts.SyntaxKind.EqualsToken&&ident(root.left,'cell'))
      store=true;root=root.right
    }
    if(index===0&&!isHandler){
      need(store&&ts.isAwaitExpression(root)&&ts.isCallExpression(root.expression))
      const call=root.expression
      need(!call.questionDotToken&&!call.typeArguments&&ident(call.expression,'pause')&&call.arguments.length===1&&
        ts.isStringLiteral(call.arguments[0])&&label(call.arguments[0].text))
      return ['await',call.arguments[0].text]
    }
    need(ts.isYieldExpression(root)&&!root.asteriskToken)
    return ['yield',expression(root.expression),store]
    })
  }
  const code=compile(body.tryBlock.statements)
  const caught=body.catchClause?.variableDeclaration
  if(body.catchClause)need(caught&&ident(caught.name,'error')&&!caught.initializer&&!caught.type&&!caught.exclamationToken)
  const plan={format:planFormat,code,...(caught?{handler:compile(body.catchClause.block.statements,true)}:{})}
  admit(plan)
  return plan
}

function admit(plan){
  need((exact(plan,'code,format')||exact(plan,'code,format,handler'))&&(plan.format===planFormat||plan.format===intrinsicAsyncGeneratorFormat||plan.format===completingAsyncGeneratorFormat||plan.format===queuedIntrinsicAsyncGeneratorFormat))
  function term(row,depth=0,isHandler=false){
    need(Array.isArray(row)&&depth<=4)
    if(row[0]==='cell'||isHandler&&row[0]==='error')need(row.length===1)
    else if(row[0]==='value')need(row.length===2&&integer(row[1]))
    else {need(row[0]==='+'&&row.length===3);term(row[1],depth+1,isHandler);term(row[2],depth+1,isHandler)}
  }
  function rows(code,isHandler=false){
    need(Array.isArray(code)&&code.length>=(isHandler?1:3)&&code.length<=4)
    for(const [i,row] of code.entries()){
      need(Array.isArray(row))
      if(i===0&&!isHandler)need(row.length===2&&(plan.format!==planFormat ? row[0]==='intrinsic-await'&&integer(row[1]) : row[0]==='await'&&label(row[1])))
      else if(i===code.length-1){need(row.length===2&&row[0]==='return');term(row[1],0,isHandler)}
      else {need(row.length===3&&row[0]==='yield'&&typeof row[2]==='boolean');term(row[1],0,isHandler)}
    }
  }
  rows(plan.code)
  if(Object.hasOwn(plan,'handler'))rows(plan.handler,true)
}

const pin=(plan)=>JSON.stringify([plan.format,plan.code,...(plan.handler?[plan.handler]:[])])
const initial=(plan,input)=>({format:stateFormatFor(plan),plan:pin(plan),input,frame:{pc:0,cell:input,status:'start'},
  queue:[],jobs:[],results:[],observations:[],journal:[],nextId:0})

function admitEvent(event){
  need(event&&typeof event==='object'&&!types.isProxy(event)&&
    (Object.getPrototypeOf(event)===Object.prototype||Object.getPrototypeOf(event)===null))
  const descriptors=Object.getOwnPropertyDescriptors(event)
  need(Reflect.ownKeys(descriptors).every(k=>typeof k==='string'&&Object.hasOwn(descriptors[k],'value')&&descriptors[k].enumerable))
  const value=Object.fromEntries(Object.entries(descriptors).map(([k,d])=>[k,d.value]))
  need(value.format===eventFormat)
  if(value.kind==='tick'||value.kind==='intrinsic-reaction')need(exact(value,'format,kind'))
  else if(['next','return','throw'].includes(value.kind))need(exact(value,'format,id,kind,value')&&Number.isInteger(value.id)&&
    (integer(value.value)||value.kind==='throw'&&typeof value.value==='string'&&value.value.length<=80))
  else need(exact(value,'format,kind,step,value')&&value.step===0&&
    (value.kind==='fixture-resolve'&&integer(value.value)||value.kind==='fixture-reject'&&
      (integer(value.value)||typeof value.value==='string'&&value.value.length<=80)))
  return Object.freeze(value)
}

export function startAsyncGenerator(plan,input){
  admit(plan);need(integer(input));return initial(plan,input)
}

function transition(plan,state,event){
  const frame=state.frame
  const current=()=>state.queue[0]
  const schedule=()=>{if(current())state.jobs.push({kind:current().kind==='return'?'run-return':current().kind==='throw'?'run-throw':'run-next',id:current().id})}
  if(['next','return','throw'].includes(event.kind)){
    need(event.id===state.nextId&&state.nextId<5&&state.queue.length<(plan.format===queuedIntrinsicAsyncGeneratorFormat?3:2))
    state.nextId++
    state.queue.push({id:event.id,value:event.value,...(event.kind==='next'?{}:{kind:event.kind})})
    if(state.queue.length===1)schedule()
  } else if(event.kind==='intrinsic-reaction'){
    need(plan.format!==planFormat&&frame.status==='await'&&state.jobs.length===0&&current())
    state.jobs.push({kind:'resume-intrinsic',id:current().id,value:plan.code[0][1]})
    frame.status='await-received'
  } else if(event.kind==='fixture-resolve'||event.kind==='fixture-reject'){
    need(plan.format===planFormat)
    need(frame.status==='await'&&state.jobs.length===0&&current())
    state.jobs.push({kind:'resume-fixture',id:current().id,value:event.value,...(event.kind==='fixture-reject'?{abrupt:true}:{})})
    frame.status='await-received'
  } else {
    need(state.jobs.length===1&&current())
    const job=state.jobs.shift()
    need(job.id===current().id)
    let code=Object.hasOwn(frame,'error')?plan.handler:plan.code
    const evaluate=([op,arg,right])=>{
      if(op==='cell')return frame.cell
      if(op==='error')return frame.error
      if(op==='value')return arg
      const result=applyEagerOperator('+',evaluate(arg),evaluate(right),need)
      need(integer(result));return result
    }
    const advance=()=>{
      const [op,operand]=code[frame.pc]
      const value=evaluate(operand)
      if(op==='return'&&(plan.format===completingAsyncGeneratorFormat||plan.format===queuedIntrinsicAsyncGeneratorFormat)){
        frame.status='return-pending'
        state.jobs.push({kind:'natural-return-reaction',id:job.id,value})
      } else if(op==='return'){
        state.observations.push(frame.cell)
        frame.status='done'
        state.jobs.push({kind:'settle-next',id:job.id,done:true,value})
      } else {
        frame.status='yield-pending'
        state.jobs.push({kind:'yield-reaction',id:job.id,value})
      }
    }
    const fail=(value)=>{
      if(plan.handler && !Object.hasOwn(frame,'error') && (frame.status==='yield'||frame.status==='await-received')){
        frame.error=value
        frame.pc=0
        code=plan.handler
        advance()
        return
      }
      if(frame.status!=='done'&&frame.status!=='start')state.observations.push(frame.cell)
      frame.status='done'
      state.jobs.push({kind:'settle-next',id:job.id,done:true,throw:value})
    }
    if(job.kind==='run-next'){
      if(frame.status==='start')frame.status='await'
      else if(frame.status==='done')state.jobs.push({kind:'settle-next',id:job.id,done:true,value:noValue})
      else {
        need(frame.status==='yield')
        if(code[frame.pc][2])frame.cell=current().value
        frame.pc++;advance()
      }
    } else if(job.kind==='run-throw'){
      need(['start','yield','done'].includes(frame.status))
      fail(current().value)
    } else if(job.kind==='run-return'){
      need(['start','yield','done'].includes(frame.status))
      if(frame.status==='yield')state.observations.push(frame.cell)
      frame.status='done'
      state.jobs.push({kind:'settle-next',id:job.id,done:true,value:current().value})
    } else if(job.kind==='resume-fixture'||job.kind==='resume-intrinsic'){
      need(frame.status==='await-received')
      if(job.abrupt)fail(job.value)
      else {frame.cell=job.value;frame.pc++;advance()}
    } else if(job.kind==='natural-return-reaction'){
      need((plan.format===completingAsyncGeneratorFormat||plan.format===queuedIntrinsicAsyncGeneratorFormat)&&frame.status==='return-pending')
      // ReturnStatement awaits its value before unwinding the finally.
      state.observations.push(frame.cell)
      frame.status='done'
      state.jobs.push({kind:'settle-next',id:job.id,done:true,value:job.value})
    } else if(job.kind==='yield-reaction'){
      need(frame.status==='yield-pending')
      frame.status='yield'
      state.jobs.push({kind:'settle-next',id:job.id,done:false,value:job.value})
    } else {
      need(job.kind==='settle-next')
      state.results.push({id:job.id,done:job.done,...(Object.hasOwn(job,'throw')?{throw:job.throw}:{value:job.value})})
      state.queue.shift()
      schedule()
    }
  }
  state.journal.push(event)
}

export function stepAsyncGenerator(plan,snapshot,event){
  admit(plan)
  need(exact(snapshot,'format,frame,input,jobs,journal,nextId,observations,plan,queue,results')&&
    snapshot.format===stateFormatFor(plan)&&snapshot.plan===pin(plan)&&integer(snapshot.input)&&
    Array.isArray(snapshot.journal)&&snapshot.journal.length<32)
  const state=initial(plan,snapshot.input)
  for(const prior of snapshot.journal)transition(plan,state,admitEvent(prior))
  need(isDeepStrictEqual(state,snapshot))
  transition(plan,state,admitEvent(event))
  return {state,request:plan.format===planFormat&&state.frame.status==='await'?{step:0,label:plan.code[0][1]}:null}
}
