import { boundedThrowSymbolDescription, ownedSymbolCompletionRef } from './owned-symbol-completion.mjs'
import { ownedRecordCompletionRef } from './owned-record-completion.mjs'
import { decodeCompletionPrimitive, encodeCompletionPrimitive, isBoundedCompletionPrimitive, isCompletionPrimitivePayload } from './owned-completion-value.mjs'
import { ownedErrorReference, validOwnedErrorDescriptor } from './owned-error-value.mjs'
import { completeFinally, normalCompletion, selectCatchBinding, selectCatchValue, throwCompletion } from './language-completion.mjs'
import { runOwnedForOfBody } from './owned-for-of.mjs'

export const loopUnionCatchGraphFormat='portable-esm-owned-array-continuation/16'
export const loopUnionCatchEnvelopeFormat='portable-linked-module-owned-array-continuation/16'
export const loopSymbolCatchGraphFormat='portable-esm-owned-array-continuation/15'
export const loopSymbolCatchEnvelopeFormat='portable-linked-module-owned-array-continuation/15'
export const loopRecordCatchGraphFormat='portable-esm-owned-array-continuation/14'
export const loopRecordCatchEnvelopeFormat='portable-linked-module-owned-array-continuation/14'
export const loopGroundCatchGraphFormat='portable-esm-owned-array-continuation/13'
export const loopGroundCatchEnvelopeFormat='portable-linked-module-owned-array-continuation/13'
export const loopSpecialCatchGraphFormat='portable-esm-owned-array-continuation/12'
export const loopSpecialCatchEnvelopeFormat='portable-linked-module-owned-array-continuation/12'
export const loopExactCatchGraphFormat='portable-esm-owned-array-continuation/11'
export const loopExactCatchEnvelopeFormat='portable-linked-module-owned-array-continuation/11'
export const loopMixedCatchGraphFormat='portable-esm-owned-array-continuation/10'
export const loopMixedCatchEnvelopeFormat='portable-linked-module-owned-array-continuation/10'
export const loopOwnedErrorGraphFormat='portable-esm-owned-array-continuation/9'
export const loopOwnedErrorEnvelopeFormat='portable-linked-module-owned-array-continuation/9'
export const loopAwaitCatchFinallyGraphFormat='portable-esm-owned-array-continuation/8'
export const loopAwaitCatchFinallyEnvelopeFormat='portable-linked-module-owned-array-continuation/8'
export const loopCatchFinallyGraphFormat='portable-esm-owned-array-continuation/7'
export const loopCatchFinallyEnvelopeFormat='portable-linked-module-owned-array-continuation/7'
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
export const loopOps=['owned-loop-symbol-def','owned-loop-symbol-table','owned-loop-record-def','owned-loop-error-def','owned-array-for-await-body','owned-loop-array-read']
const tuple=(x,n)=>Array.isArray(x)&&x.length===n
const number=n=>Number.isSafeInteger(n)&&n>=0&&n<=9999
const scalar=v=>tuple(v,2)&&v[0]==='number'&&number(v[1])
const iter=v=>tuple(v,1)&&v[0]==='iteration-value'
const operand=v=>scalar(v)||iter(v)
const settled=v=>tuple(v,2)&&typeof v[0]==='boolean'&&number(v[1])

export function describeOwnedResumableForOf(entry,modules,linked=false,hasCleanup=false,awaitCleanup=false,nestedCleanup=false,awaitInner=false,hasCatch=false,awaitCatch=false,withErrors=false,mixed=false,exact=false){
  if(!Array.isArray(modules)||modules.length!==1)return null
  const m=modules[0], union=exact==='union', withRecords=union||exact==='record', withSymbols=union||exact==='symbol'
  if(m?.url!==entry||!Array.isArray(m.steps)||m.steps.length>12||!Array.isArray(m.exports)||
    ![m.requests,linked?m.aliases:m.imports,linked?m.namespaces:m.namespaceImports].every(xs=>Array.isArray(xs)&&!xs.length)||
    !linked&&(!Array.isArray(m.bindings)||m.bindings.some(b=>['Promise','observe',...(withErrors?['TypeError','Error']:[]),...(mixed?['undefined']:[]),...(exact?['Object']:[]),...(['special','ground','record','symbol','union'].includes(exact)?['NaN','Infinity']:[]),...(withSymbols?['Symbol']:[])].includes(b?.[0]))||m.exports.length||m.effectImports?.length))return null
  let array,arrayLen,arrayValues,loopIndex,bodySite,cleanupSite,innerCleanupSite,catchSite,scalarCell,statements=0,cleanupStatements=0,innerStatements=0,catchStatements=0
  const idTag=linked?'cell':'binding', errorCells=new Set(), recordCells=new Set(),symbolCells=new Set(),symbolTables=new Map()
  let errorAwaits=0,primitiveAwaits=0,recordAwaits=0,symbolAwaits=0
  const completionDomains=new Set()
  const symbolRef=v=>ownedSymbolCompletionRef(v)&&symbolCells.has(v[1])
  const recordRef=v=>ownedRecordCompletionRef(v)&&recordCells.has(v[1])
  const errorRef=v=>ownedErrorReference(v)&&errorCells.has(v[1])
  const errorProjection=v=>tuple(v,2)&&v[0]==='catch-error-field'&&['name','cause'].includes(v[1])
  const awaitSeed=(v,region)=>{
    if(settled(v))return union?!!region:!withErrors||!!region||v[0]===true
    if(withErrors&&!region&&tuple(v,2)&&v[0]===false&&errorRef(v[1])){errorAwaits++;completionDomains.add('error');return true}
    if(withSymbols&&!region&&tuple(v,2)&&v[0]===false&&symbolRef(v[1])){symbolAwaits++;completionDomains.add('symbol');return true}
    if(withRecords&&!region&&tuple(v,2)&&v[0]===false&&recordRef(v[1])){recordAwaits++;completionDomains.add('record');return true}
    if(mixed&&tuple(v,2)&&v[0]===false&&isCompletionPrimitivePayload(v[1],exact)){
      if(!region){primitiveAwaits++;completionDomains.add(v[1][1])}
      return true
    }
    return false
  }
  function validRejectionTree(v,reachable,depth=0){
    if(!reachable.length)return false
    if(tuple(v,4)&&v[0]==='if-iteration-equal'&&number(v[1])){
      if(depth>=2)return false
      return validRejectionTree(v[2],reachable.filter(x=>x===v[1]),depth+1)&&
        validRejectionTree(v[3],reachable.filter(x=>x!==v[1]),depth+1)
    }
    return awaitSeed(v,false)
  }
  function validBlock(body,depth=0,cleanup=false,knownRecord=false,knownSymbol=undefined){
    if(!Array.isArray(body)||body.length>8||depth>2)return false
    for(const op of body){
      if(!Array.isArray(op)||++statements>(nestedCleanup||hasCatch?32:hasCleanup?24:16)||
        cleanup==='inner'&&++innerStatements>8||cleanup==='catch'&&++catchStatements>(union?13:exact?9:8)||cleanup===true&&++cleanupStatements>8)return false
      const [tag,a,b,c,d]=op
      const value=v=>operand(v)||cleanup==='catch'&&(withErrors?(!mixed&&errorProjection(v)||knownRecord&&tuple(v,1)&&v[0]==='catch-record-field'||knownSymbol!==undefined&&tuple(v,2)&&v[0]==='catch-symbol-field'&&symbolTables.get(v[1])?.has(knownSymbol)):tuple(v,1)&&v[0]==='catch-value')
      const catchError=v=>withErrors&&cleanup==='catch'&&(errorRef(v)||recordRef(v)||symbolRef(v)||tuple(v,1)&&v[0]==='catch-value'||mixed&&isCompletionPrimitivePayload(v,exact))
      if(tag==='await'){
        const previous=cleanup==='catch'?catchSite:cleanup==='inner'?innerCleanupSite:cleanup?cleanupSite:bodySite
        if(depth||cleanup==='catch'&&!awaitCatch||previous!==undefined||cleanup==='inner'&&!awaitInner||cleanup===true&&!awaitCleanup||!tuple(op,2)||
          !(union&&!cleanup?validRejectionTree(a,arrayValues):awaitSeed(a,cleanup)||tuple(a,4)&&(a[0]==='if-iteration-equal'||!withErrors&&cleanup==='catch'&&a[0]==='if-catch-equal')&&number(a[1])&&awaitSeed(a[2],cleanup)&&awaitSeed(a[3],cleanup)))return false
        if(cleanup==='catch')catchSite=body.indexOf(op)
        else if(cleanup==='inner')innerCleanupSite=body.indexOf(op)
        else if(cleanup)cleanupSite=body.indexOf(op)
        else bodySite=body.indexOf(op)
      }else if(tag==='observe'){
        if(!tuple(op,2)||!value(a))return false
      }else if(tag==='set'){
        if(withRecords&&cleanup==='catch'&&recordCells.has(a)&&b==='value'&&tuple(op,4)&&scalar(c))continue
        if(union||!tuple(op,4)||a!==array||typeof b!=='string'||!/^[0-3]$/.test(b)||Number(b)>=arrayLen||!value(c)||withErrors&&errorProjection(c)&&c[1]!=='cause')return false
      }else if(tag==='if-equal'||tag==='if-same'&&exact&&cleanup==='catch'){
        if(!tuple(op,5)||!(value(a)||catchError(a))||!(value(b)||catchError(b))||!validBlock(c,depth+1,cleanup,knownRecord||cleanup==='catch'&&tuple(a,1)&&a[0]==='catch-value'&&recordRef(b),cleanup==='catch'&&tuple(a,1)&&a[0]==='catch-value'&&symbolRef(b)?b[1]:knownSymbol)||!validBlock(d,depth+1,cleanup,knownRecord,knownSymbol))return false
      }else if(tag==='throw'&&cleanup==='catch'){
        if(depth||!tuple(op,2)||union&&(!tuple(a,1)||a[0]!=='catch-value')||!(withErrors?catchError(a):value(a)||tuple(a,2)&&a[0]==='catch-add'&&number(a[1])))return false
      }else if(union&&!cleanup||!tuple(op,1)||!['break','continue'].includes(tag))return false
    }
    return true
  }
  for(const [pc,op] of m.steps.entries()){
    if(!Array.isArray(op))return null
    const [tag,a,b,c]=op
    const knownOther=id=>array===id||recordCells.has(id)||errorCells.has(id)||symbolCells.has(id)||symbolTables.has(id)
    if(tag==='owned-loop-symbol-def'){
      if(!withSymbols||loopIndex!==undefined||!tuple(op,3)||typeof a!=='string'||knownOther(a)||symbolCells.size>=3||!boundedThrowSymbolDescription(b))return null
      symbolCells.add(a)
    }else if(tag==='owned-loop-symbol-table'){
      if(!withSymbols||loopIndex!==undefined||!tuple(op,3)||typeof a!=='string'||knownOther(a)||symbolTables.size>=1||
        !tuple(b,2)||!b.every(slot=>tuple(slot,2)&&symbolCells.has(slot[0])&&number(slot[1]))||b[0][0]===b[1][0])return null
      symbolTables.set(a,new Set(b.map(([key])=>key)))
    }else if(tag==='owned-loop-record-def'){
      if(!withRecords||loopIndex!==undefined||!tuple(op,3)||typeof a!=='string'||a===array||errorCells.has(a)||recordCells.has(a)||recordCells.size>=3||!number(b))return null
      recordCells.add(a)
    }else if(tag==='owned-loop-error-def'){
      if(!withErrors||loopIndex!==undefined||!tuple(op,3)||typeof a!=='string'||a===array||errorCells.has(a)||recordCells.has(a)||
        errorCells.size>=3||!validOwnedErrorDescriptor(b))return null
      errorCells.add(a)
    }else if(tag==='owned-array-def'){
      if(!tuple(op,3)||array||typeof a!=='string'||errorCells.has(a)||recordCells.has(a)||symbolCells.has(a)||symbolTables.has(a)||!Array.isArray(b)||b.length<2||b.length>4||!Array.from(b).every(scalar))return null
      array=a;arrayLen=b.length;arrayValues=b.map(value=>value[1])
    }else if(tag==='owned-array-for-await-body'){
      if(!tuple(op,withErrors?9:hasCatch?8:nestedCleanup?7:awaitCleanup?6:hasCleanup?5:4)||loopIndex!==undefined||typeof a!=='string'||a!==array||c!==arrayLen||
        !validBlock(b)||bodySite===undefined||hasCleanup&&(!validBlock(op[4],0,true)||!cleanupStatements||statements-cleanupStatements>16)||awaitCleanup&&(cleanupSite===undefined||op[5]!==arrayLen*(awaitInner||awaitCatch?3:2))||
        nestedCleanup&&(!validBlock(op[6],0,'inner')||!innerStatements)||awaitInner&&innerCleanupSite===undefined||
        hasCatch&&(op[6]!==null||!validBlock(op[7],0,'catch')||!catchStatements)||awaitCatch&&catchSite===undefined||withErrors&&(op[8]!==(union?'union-completion':exact==='symbol'?'symbol-completion':exact==='record'?'record-completion':exact==='ground'?'ground-completion':exact==='special'?'special-completion':exact?'exact-completion':mixed?'mixed-completion':'owned-error')||(union?(completionDomains.size<2||symbolAwaits&&!symbolTables.size):exact==='symbol'?(!symbolAwaits||!symbolTables.size):exact==='record'?!recordAwaits:!errorAwaits||mixed&&!primitiveAwaits)))return null
      loopIndex=pc
    }else if(tag==='owned-loop-array-read'){
      if(!tuple(op,4)||loopIndex===undefined||scalarCell||typeof a!=='string'||a===array||errorCells.has(a)||recordCells.has(a)||b!==array||!number(c)||c>=arrayLen)return null
      scalarCell=a
    }else if(tag==='observe'){
      if(!tuple(op,2)||!(scalar(a)||tuple(a,2)&&a[0]===idTag&&a[1]===scalarCell))return null
    }else return null
  }
  const exports=linked?m.exports:m.bindings.filter(b=>b?.[2]).map(b=>[b[0],b[0]])
  if(!scalarCell||exports.length!==1||!tuple(exports[0],2)||exports[0][1]!==scalarCell)return null
  return {module:entry,awaitSites:[loopIndex],loopIndex,bodySite,array,arrayLength:arrayLen,bodyStatements:statements-cleanupStatements-innerStatements-catchStatements,...(hasCleanup?{cleanupStatements}:{}),...(awaitCleanup?{cleanupSite,reactionLimit:arrayLen*(awaitInner||awaitCatch?3:2)}:{}),...(nestedCleanup?{cleanupDepth:2,innerCleanupStatements:innerStatements}:{}),...(awaitInner?{innerCleanupSite}:{}),...(hasCatch?{catchStatements}:{}),...(awaitCatch?{catchSite}:{}),...(withErrors?{ownedErrorCells:[...errorCells]}:{}),...(mixed?{mixedCompletion:true}:{}),...(exact?{exactCompletion:exact}:{}),...(union?{completionDomains:[...completionDomains].sort()}:{}),...(withSymbols&&symbolCells.size?{ownedSymbolCompletionCells:[...symbolCells],ownedSymbolCompletionTables:[...symbolTables.keys()]}:{}),...(withRecords&&recordCells.size?{ownedRecordCompletionCells:[...recordCells]}:{}),steps:m.steps.length}
}

// Ordinary loop fragments use the existing typed control reducer. The frame
// carries only the bounded body PC and lexical iteration value across an
// intrinsic Promise reaction, never a caller-provided resume instruction.
export function advanceOwnedResumableForOf(frame,ports,body,limit,cleanup,rejected,awaitCleanup=false,innerCleanup,catchBody,resumedSite,custom=false){
  const privatelyOwned=value=>ports.symbolStore?.has(value)?ports.symbolStore:ports.recordStore?.has(value)?ports.recordStore:ports.errorStore?.has(value)?ports.errorStore:null
  const encodeAbrupt=value=>privatelyOwned(value)?.project(value,'reference')??
    (ports.mixedCompletion?encodeCompletionPrimitive(value,ports.exactCompletion):value)
  const decodeAbrupt=(value,fallback=raw=>raw)=>{
    if(ports.symbolStore&&ownedSymbolCompletionRef(value))return ports.symbolStore.get(value)
    if(ports.recordStore&&ownedRecordCompletionRef(value))return ports.recordStore.get(value)
    if(ports.errorStore&&ownedErrorReference(value))return ports.errorStore.get(value)
    if(ports.mixedCompletion&&isCompletionPrimitivePayload(value,ports.exactCompletion))
      return decodeCompletionPrimitive(value,ports.exactCompletion)
    return fallback(value)
  }
  const settleIteration=pending=>{
    if(custom&&(pending.kind==='throw'||pending.kind==='break')){
      const original=pending
      pending=frame.cursor.close(pending)
      ports.pushIteratorClose?.(original,pending)
    }
    if(pending.kind==='throw')return {kind:'intrinsic-rejection',scalar:encodeAbrupt(pending.value),...(pending.origin?{origin:pending.origin}:{})}
    if(pending.kind==='break')return {kind:'complete',completion:'break'}
    frame.pc=null
  }
  const suspension=(a,phase,bodySite,region)=>{
    let selected=a
    while(typeof selected[0]!=='boolean')
      selected=(selected[0]==='if-catch-equal'?frame.catcher.bound:frame.value)===selected[1]?selected[2]:selected[3]
    const [fulfilled,scalar]=selected
    return {kind:'intrinsic-await',fulfilled,scalar,bodySite,phase,...(innerCleanup||catchBody||custom?{region}:{})}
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
    ports.pushCleanup?.(pending,outcome,innerCleanup||catchBody?region:undefined)
    return enterCleanup(completeFinally(pending,outcome))
  }
  function enterCatch(reason){
    const bodyThrow=c=>c.kind==='throw'&&c.origin?.region==='body'
    const bound=ports.errorStore?
      selectCatchBinding(reason,bodyThrow,value=>privatelyOwned(value)||ports.mixedCompletion&&isBoundedCompletionPrimitive(value,ports.exactCompletion)):selectCatchValue(reason,bodyThrow)
    if(!bound)throw Error('Invalid lexical loop catch entry')
    ports.pushCatch?.(reason.origin,bound.value)
    frame.catcher={pc:0,bound:bound.value,origin:reason.origin}
  }
  function closeCatch(pending){
    delete frame.catcher
    return finishIteration(pending)
  }
  if(rejected){
    if(!cleanup&&!custom||frame.pc===null)throw Error('Inactive owned loop cleanup')
    const reason=throwCompletion({value:decodeAbrupt(rejected.value),...(awaitCleanup||custom?{origin:rejected.site}:{})})
    if(frame.finally){
      const result=finishCleanup(reason)
      if(result)return result
    }else if(frame.catcher){
      const result=closeCatch(reason)
      if(result)return result
    }else if(catchBody){
      const result=enterCatch(reason)
      if(result)return result
    }else{
      const result=finishIteration(reason)
      if(result)return result
    }
  }
  for(;;){
    if(frame.catcher){
      const catcher=frame.catcher
      if(catcher.pc===catchBody.length){
        const result=closeCatch(normalCompletion())
        if(result)return result
        continue
      }
      const pc=catcher.pc++,op=catchBody[pc]
      if(op[0]==='await')return suspension(op[1],'catch',pc,'catch')
      const local={...ports,evaluate:v=>v[0]==='catch-value'?catcher.bound:
        v[0]==='catch-symbol-field'?ports.readSymbolSlot(v[1],catcher.bound):v[0]==='catch-record-field'?ports.recordStore.project(catcher.bound,'value'):v[0]==='catch-add'?catcher.bound+v[1]:v[0]==='catch-error-field'?ports.errorStore.project(catcher.bound,v[1]):
          decodeAbrupt(v,ports.evaluate)}
      let done=runOwnedForOfBody(local,[op],frame.value)
      if(done.kind==='throw'){
        const owner=resumedSite?.region==='catch'?resumedSite:catcher.origin
        done=throwCompletion({value:done.value,origin:{pc:owner.pc,occurrence:owner.occurrence,phase:'catch',region:'catch',bodySite:pc}})
      }
      if(done.kind!=='normal'){
        const result=closeCatch(done)
        if(result)return result
      }
      continue
    }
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
      if(custom&&next.kind==='throw'){
        return {kind:'intrinsic-rejection',scalar:next.value,origin:next.origin}
      }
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
