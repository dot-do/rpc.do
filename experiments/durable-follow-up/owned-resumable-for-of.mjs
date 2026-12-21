import { completeFinally, normalCompletion, throwCompletion } from './language-completion.mjs'
import { runOwnedForOfBody } from './owned-for-of.mjs'

export const loopDoubleAwaitFinallyGraphFormat='portable-esm-owned-array-continuation/6'
export const loopDoubleAwaitFinallyEnvelopeFormat='portable-linked-module-owned-array-continuation/6'
export const loopNestedFinallyGraphFormat='portable-esm-owned-array-continuation/5'
export const loopNestedFinallyEnvelopeFormat='portable-linked-module-owned-array-continuation/5'
export const loopAwaitFinallyGraphFormat='portable-esm-owned-array-continuation/4'
export const loopAwaitFinallyEnvelopeFormat='portable-linked-module-owned-array-continuation/4'
export const loopFinallyGraphFormat='portable-esm-owned-array-continuation/3'
export const loopFinallyEnvelopeFormat='portable-linked-module-owned-array-continuation/3'
export const loopGraphFormat='portable-esm-owned-array-continuation/2'
export const loopEnvelopeFormat='portable-linked-module-owned-array-continuation/2'
export const loopOps=['owned-array-for-await-body','owned-loop-array-read']
const tuple=(x,n)=>Array.isArray(x)&&x.length===n
const number=n=>Number.isSafeInteger(n)&&n>=0&&n<=9999
const scalar=v=>tuple(v,2)&&v[0]==='number'&&number(v[1])
const iter=v=>tuple(v,1)&&v[0]==='iteration-value'
const operand=v=>scalar(v)||iter(v)
const settled=v=>tuple(v,2)&&typeof v[0]==='boolean'&&number(v[1])

export function describeOwnedResumableForOf(entry,modules,linked=false,hasCleanup=false,awaitCleanup=false,nestedCleanup=false,awaitInner=false){
  if(!Array.isArray(modules)||modules.length!==1)return null
  const m=modules[0]
  if(m?.url!==entry||!Array.isArray(m.steps)||m.steps.length>12||!Array.isArray(m.exports)||
    ![m.requests,linked?m.aliases:m.imports,linked?m.namespaces:m.namespaceImports].every(xs=>Array.isArray(xs)&&!xs.length)||
    !linked&&(!Array.isArray(m.bindings)||m.bindings.some(b=>['Promise','observe'].includes(b?.[0]))||m.exports.length||m.effectImports?.length))return null
  let array,arrayLen,loopIndex,bodySite,cleanupSite,innerCleanupSite,scalarCell,statements=0,cleanupStatements=0,innerStatements=0
  const idTag=linked?'cell':'binding'
  function validBlock(body,depth=0,cleanup=false){
    if(!Array.isArray(body)||body.length>8||depth>2)return false
    for(const op of body){
      if(!Array.isArray(op)||++statements>(nestedCleanup?32:hasCleanup?24:16)||
        cleanup==='inner'&&++innerStatements>8||cleanup===true&&++cleanupStatements>8)return false
      const [tag,a,b,c,d]=op
      if(tag==='await'){
        const previous=cleanup==='inner'?innerCleanupSite:cleanup?cleanupSite:bodySite
        if(depth||previous!==undefined||cleanup==='inner'&&!awaitInner||cleanup===true&&!awaitCleanup||!tuple(op,2)||
          !(settled(a)||tuple(a,4)&&a[0]==='if-iteration-equal'&&number(a[1])&&settled(a[2])&&settled(a[3])))return false
        if(cleanup==='inner')innerCleanupSite=body.indexOf(op)
        else if(cleanup)cleanupSite=body.indexOf(op)
        else bodySite=body.indexOf(op)
      }else if(tag==='observe'){
        if(!tuple(op,2)||!operand(a))return false
      }else if(tag==='set'){
        if(!tuple(op,4)||a!==array||typeof b!=='string'||!/^[0-3]$/.test(b)||Number(b)>=arrayLen||!operand(c))return false
      }else if(tag==='if-equal'){
        if(!tuple(op,5)||!operand(a)||!operand(b)||!validBlock(c,depth+1,cleanup)||!validBlock(d,depth+1,cleanup))return false
      }else if(!tuple(op,1)||!['break','continue'].includes(tag))return false
    }
    return true
  }
  for(const [pc,op] of m.steps.entries()){
    if(!Array.isArray(op))return null
    const [tag,a,b,c]=op
    if(tag==='owned-array-def'){
      if(!tuple(op,3)||array||typeof a!=='string'||!Array.isArray(b)||b.length<2||b.length>4||!Array.from(b).every(scalar))return null
      array=a;arrayLen=b.length
    }else if(tag==='owned-array-for-await-body'){
      if(!tuple(op,nestedCleanup?7:awaitCleanup?6:hasCleanup?5:4)||loopIndex!==undefined||typeof a!=='string'||a!==array||c!==arrayLen||
        !validBlock(b)||bodySite===undefined||hasCleanup&&(!validBlock(op[4],0,true)||!cleanupStatements||statements-cleanupStatements>16)||awaitCleanup&&(cleanupSite===undefined||op[5]!==arrayLen*(awaitInner?3:2))||
        nestedCleanup&&(!validBlock(op[6],0,'inner')||!innerStatements)||awaitInner&&innerCleanupSite===undefined)return null
      loopIndex=pc
    }else if(tag==='owned-loop-array-read'){
      if(!tuple(op,4)||loopIndex===undefined||scalarCell||typeof a!=='string'||a===array||b!==array||!number(c)||c>=arrayLen)return null
      scalarCell=a
    }else if(tag==='observe'){
      if(!tuple(op,2)||!(scalar(a)||tuple(a,2)&&a[0]===idTag&&a[1]===scalarCell))return null
    }else return null
  }
  const exports=linked?m.exports:m.bindings.filter(b=>b?.[2]).map(b=>[b[0],b[0]])
  if(!scalarCell||exports.length!==1||!tuple(exports[0],2)||exports[0][1]!==scalarCell)return null
  return {module:entry,awaitSites:[loopIndex],loopIndex,bodySite,array,arrayLength:arrayLen,bodyStatements:statements-cleanupStatements-innerStatements,...(hasCleanup?{cleanupStatements}:{}),...(awaitCleanup?{cleanupSite,reactionLimit:arrayLen*(awaitInner?3:2)}:{}),...(nestedCleanup?{cleanupDepth:2,innerCleanupStatements:innerStatements}:{}),...(awaitInner?{innerCleanupSite}:{}),steps:m.steps.length}
}

// Ordinary loop fragments use the existing typed control reducer. The frame
// carries only the bounded body PC and lexical iteration value across an
// intrinsic Promise reaction, never a caller-provided resume instruction.
export function advanceOwnedResumableForOf(frame,ports,body,limit,cleanup,rejected,awaitCleanup=false,innerCleanup){
  const settleIteration=pending=>{
    if(pending.kind==='throw')return {kind:'intrinsic-rejection',scalar:pending.value,...(pending.origin?{origin:pending.origin}:{})}
    if(pending.kind==='break')return {kind:'complete',completion:'break'}
    frame.pc=null
  }
  const suspension=(a,phase,bodySite,region)=>{
    const [fulfilled,scalar]=typeof a[0]==='boolean'?a:frame.value===a[1]?a[2]:a[3]
    return {kind:'intrinsic-await',fulfilled,scalar,bodySite,phase,...(innerCleanup?{region}:{})}
  }
  // Peel owned cleanup regions one at a time. A handler owns its PC
  // until it finishes, and its completion becomes the next region's input.
  const enterCleanup=pending=>{
    const handler=frame.cleanupStack.pop()
    if(!handler){
      delete frame.cleanupStack
      return settleIteration(pending)
    }
    frame.finally={...handler,pc:0,pending}
  }
  const finishIteration=pending=>{
    if(awaitCleanup){
      frame.cleanupStack=[{operations:cleanup,region:'outer-cleanup'}]
      if(innerCleanup)frame.cleanupStack.push({operations:innerCleanup,region:'inner-cleanup'})
      return enterCleanup(pending)
    }
    if(cleanup){
      const result=runOwnedForOfBody(ports,cleanup,frame.value)
      ports.pushCleanup?.(pending,result)
      pending=completeFinally(pending,result)
    }
    return settleIteration(pending)
  }
  const finishCleanup=outcome=>{
    const {pending,region}=frame.finally
    delete frame.finally
    ports.pushCleanup?.(pending,outcome,innerCleanup?region:undefined)
    return enterCleanup(completeFinally(pending,outcome))
  }
  if(rejected){
    if(!cleanup||frame.pc===null)throw Error('Inactive owned loop cleanup')
    const reason=throwCompletion({value:rejected.value,...(awaitCleanup?{origin:rejected.site}:{})})
    const result=frame.finally?finishCleanup(reason):finishIteration(reason)
    if(result)return result
  }
  for(;;){
    if(frame.finally){
      const handler=frame.finally
      if(handler.pc===handler.operations.length){
        const result=finishCleanup(normalCompletion())
        if(result)return result
        continue
      }
      const [tag,a,...tail]=handler.operations[handler.pc++]
      if(tag==='await')return suspension(a,'cleanup',handler.pc-1,handler.region)
      const outcome=runOwnedForOfBody(ports,[[tag,a,...tail]],frame.value)
      if(outcome.kind!=='normal'){
        const result=finishCleanup(outcome)
        if(result)return result
      }
      continue
    }
    if(frame.pc===null){
      const index=frame.cursor.position(),next=frame.cursor.next()
      if(next.done)return {kind:'complete',completion:'exhausted'}
      if(index>=limit)throw Error('Owned suspended loop exhausted its iteration budget')
      frame.pc=0
      frame.value=next.value
      ports.pushIteration(index,next.value)
    }
    if(frame.pc===body.length){
      const result=finishIteration(normalCompletion())
      if(result)return result
      continue
    }
    const [tag,a,...tail]=body[frame.pc++]
    if(tag==='await')return suspension(a,'body',frame.pc-1,'body')
    const done=runOwnedForOfBody(ports,[[tag,a,...tail]],frame.value)
    if(done.kind==='break'||done.kind==='continue'){
      const result=finishIteration(done)
      if(result)return result
    }
  }
}
