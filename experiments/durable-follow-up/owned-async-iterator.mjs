import { returnCompletion, throwCompletion, normalCompletion } from './language-completion.mjs'
import { openOwnedAsyncIterator, openOwnedIterator, selectIteratorCloseCompletion, validOwnedIterator } from './owned-iterator.mjs'
import { asyncPulseValues } from './owned-async-generator.mjs'

export const asyncFromSyncGraphFormat='portable-esm-owned-async-iterator/2'
export const asyncFromSyncEnvelopeFormat='portable-linked-module-owned-async-iterator/2'
export const asyncIteratorGraphFormat='portable-esm-owned-async-iterator/1'
export const asyncIteratorEnvelopeFormat='portable-linked-module-owned-async-iterator/1'
export const asyncIteratorOps=['owned-async-iterator-def','owned-async-iterator-loop','owned-async-pulse']
const tuple=(x,n)=>Array.isArray(x)&&x.length===n
const number=n=>Number.isInteger(n)&&n>=0&&n<=9999
const scalar=x=>tuple(x,2)&&x[0]==='number'&&number(x[1])
const operand=x=>scalar(x)||tuple(x,1)&&x[0]==='iteration-value'

function finite(plan,fromSync){
  if(!validOwnedIterator(plan,!fromSync,fromSync))return false
  const ports={observe:()=>{},effect:()=>{}}
  const settle=(iterator,request)=>request.kind==='settled'?request.completion:iterator.reaction().completion
  try{
    for(let prefix=1;prefix<=5;prefix++){
      const iterator=fromSync?openOwnedAsyncFromSync(plan,ports):openOwnedAsyncIterator(plan,ports)
      for(let i=0;i<prefix;i++){
        const next=settle(iterator,iterator.request('next'))
        if(next.kind==='throw'||next.value.done)return true
        if(!number(next.value.value)||i===4)return false
        if(i===prefix-1&&!settle(iterator,iterator.request('return')))return false
      }
    }
  }catch{ return false }
  return false
}

export function describeOwnedAsyncIterator(entry,modules,linked=false,fromSync=false){
  if(!Array.isArray(modules)||modules.length!==1)return null
  const m=modules[0]
  if(m?.url!==entry||!Array.isArray(m.steps)||m.steps.length>12||!Array.isArray(m.exports)||
    ![m.requests,linked?m.aliases:m.imports,linked?m.namespaces:m.namespaceImports].every(xs=>Array.isArray(xs)&&!xs.length)||
    !linked&&(!Array.isArray(m.bindings)||m.bindings.some(b=>['Promise','observe','Symbol','undefined'].includes(b?.[0]))||m.exports.length||m.effectImports?.length))return null
  let iterator,output,loopPC,statements=0,write=false,pulses=0
  const idTag=linked?'cell':'binding'
  function block(body,depth=0){
    if(!Array.isArray(body)||body.length>8||depth>2)return false
    for(const op of body){
      if(!Array.isArray(op)||++statements>16)return false
      const [tag,a,b,c,d]=op
      if(tag==='observe'||tag==='throw'){
        if(!tuple(op,2)||!operand(a))return false
      }else if(tag==='write-scalar'){
        if(!tuple(op,3)||a!==output||!operand(b))return false
        write=true
      }else if(tag==='if-equal'){
        if(!tuple(op,5)||!operand(a)||!operand(b)||!block(c,depth+1)||!block(d,depth+1))return false
      }else if(!tuple(op,1)||!['break','continue'].includes(tag))return false
    }
    return true
  }
  for(const [pc,op] of m.steps.entries()){
    if(!Array.isArray(op))return null
    const [tag,a,b]=op
    if(tag==='owned-async-iterator-def'){
      if(!tuple(op,3)||iterator||typeof a!=='string'||a===output||!finite(b,fromSync))return null
      iterator=a
    }else if(tag==='init'){
      if(!tuple(op,3)||output||typeof a!=='string'||a===iterator||!scalar(b))return null
      output=a
    }else if(tag==='owned-async-iterator-loop'){
      if(!tuple(op,3)||loopPC!==undefined||!iterator||a!==iterator||!output||!block(b)||!write)return null
      loopPC=pc
    }else if(tag==='owned-async-pulse'){
      if(!tuple(op,2)||loopPC!==undefined||!asyncPulseValues(a)||++pulses>1)return null
    }else if(tag==='observe'){
      if(!tuple(op,2)||!(scalar(a)||tuple(a,2)&&a[0]===idTag&&a[1]===output))return null
    }else return null
  }
  const exports=linked?m.exports:m.bindings.filter(b=>b?.[2]).map(b=>[b[0],b[0]])
  if(loopPC===undefined||exports.length!==1||!tuple(exports[0],2)||exports[0][1]!==output||
    !linked&&!m.bindings.some(b=>b?.[0]===output&&b[1]===true))return null
  return {module:entry,asyncIterator:true,iterator,output,loopPC,...(fromSync?{methodAwaits:0,adapterUnwrapPaths:2,asyncFromSync:true}:{methodAwaits:2}),maxYields:4,bodyStatements:statements,steps:m.steps.length}
}

// The linked FIFO owns both the producer's intrinsic resume and the
// separate for-await consumer reaction. Pending body completion is retained
// while AsyncIteratorClose awaits the authored private return method.
export function createOwnedAsyncIteratorLoop(plan,{enqueue,observe,effect,signal,body,complete,close,fromSync=false,valueClose}){
  const iterator=fromSync?openOwnedAsyncFromSync(plan,{observe,effect,valueClose}):openOwnedAsyncIterator(plan,{observe,effect})
  let expected,method,pending,result,requestId=0,yields=0,finished=false
  function schedule(phase){
    if(expected||finished)throw Error('Duplicate private async iterator turn')
    expected={phase,method,requestId}
    enqueue(expected)
  }
  function accept(outcome){
    if(outcome.kind==='intrinsic-await')schedule('method-await')
    else if(outcome.kind==='unwrap')schedule('unwrap')
    else if(outcome.kind==='settled'){
      result=outcome.completion
      schedule('consumer')
    }else throw Error('Unknown private iterator transition')
  }
  function request(kind){method=kind;requestId++;accept(iterator.request(kind))}
  function finish(completion){finished=true;complete(completion)}
  return {
    start(){if(requestId)throw Error('Duplicate private iterator start');request('next')},
    inspect(){return {requestId,method,phase:expected?.phase??'complete',yields,...(pending?{pending:{...pending}}:{})}},
    turn(job){
      if(!expected||expected.phase!==job.phase||expected.method!==job.method||expected.requestId!==job.requestId)
        throw Error('Stale private async iterator reaction')
      expected=null
      signal(job)
      if(job.phase==='method-await'||job.phase==='unwrap'){accept(iterator.reaction());return}
      if(method==='return'){
        const selected=selectIteratorCloseCompletion(pending,result)
        close(pending,selected)
        finish(selected)
      }else if(result.kind==='throw')finish(result)
      else if(result.value.done)finish(normalCompletion())
      else{
        if(++yields>4)throw Error('Owned async iterator consumer exhausted its bound')
        const completion=body(result.value.value)
        if(completion.kind==='break'||completion.kind==='throw'){
          pending=completion
          request('return')
        }else request('next')
      }
    },
  }
}

// ECMA-262 (2026) §27.1.5.2.1/.2/.4. The adapter reaction unwraps
// the result value; the consumer does not see a Promise or iterator object.
// Only the next-side, non-done value rejection performs synchronous close.
function openOwnedAsyncFromSync(plan,ports){
  const cursor=openOwnedIterator(plan,ports,true)
  let pending
  return {
    request(method){
      if(pending)throw Error('Inactive Async-from-Sync request')
      const completion=method==='return'?cursor.returnResult():undefined
      if(completion?.kind==='throw')return {kind:'settled',completion}
      const extracted=method==='return'?completion.value:cursor.next()
      if(extracted.kind==='throw')return {kind:'settled',completion:extracted}
      pending={method,done:extracted.done??method==='return',value:extracted.value}
      return {kind:'unwrap'}
    },
    reaction(){
      if(!pending)throw Error('Inactive Async-from-Sync unwrap')
      const {method,done,value}=pending
      pending=undefined
      if(value?.kind==='intrinsic-promise'&&!value.fulfilled){
        let completion=throwCompletion({reason:'number',value:value.value,origin:{kind:'owned-async-from-sync',phase:method+'-value'}})
        if(!done&&method==='next'){
          completion=cursor.close(completion)
          ports.valueClose?.(completion)
        }
        return {kind:'settled',completion}
      }
      return {kind:'settled',completion:returnCompletion({done,value:value?.kind==='intrinsic-promise'?value.value:value})}
    },
  }
}
