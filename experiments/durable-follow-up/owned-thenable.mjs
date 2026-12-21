import { returnCompletion, throwCompletion, selectCatchValue } from './language-completion.mjs'
import { ownedExpressionValue, reduceOwnedMemberCall } from './owned-member-call.mjs'

import { readResolvedOwnedDescriptor } from './owned-ordinary-get.mjs'

const integer = n => Number.isSafeInteger(n) && n >= 0 && n <= 9999
const argument = v => v==='this-value'||integer(v)
const pair = op => Array.isArray(op)&&op.length===2
const method = (ops,nested=false) => Array.isArray(ops)&&ops.length>0&&ops.length<=6&&
  Array.from(ops).every(op => pair(op)&&(op[0]==='throw'?integer(op[1]):
    op[0]==='resolve-nested' ? nested&&validOwnedThenable(op[1],true)&&ownedThenableKind(op[1])!=='noncallable':
    ['observe','resolve','reject'].includes(op[0])&&argument(op[1])))&&
  (nested?ops.find(([tag])=>tag!=='observe')?.[0]==='resolve-nested'&&ops.filter(([tag])=>tag==='resolve-nested').length===1:
    ops.some(([tag])=>tag!=='observe'))
export const ownedThenableKind = ([,slot]) => slot?.[0]==='get-then'?'accessor':
  slot?.[0]==='noncallable'?'noncallable':'method'
export const hasOwnedNestedResolution=plan=>Array.isArray(plan?.[1])&&plan[1].some(op=>Array.isArray(op)&&op[0]==='resolve-nested')
export function validOwnedThenable(plan, propertyVariants=false, nested=false) {
  if(!pair(plan)||!integer(plan[0]))return false
  const slot=plan[1],kind=ownedThenableKind(plan)
  if(kind==='method')return method(slot,nested)
  if(nested)return false
  if(!propertyVariants||!pair(slot))return false
  if(kind==='noncallable')return integer(slot[1])
  const steps=slot[1]
  return Array.isArray(steps)&&steps.length>0&&steps.length<=4&&
    Array.from(steps).every((op,index)=>pair(op)&&(index===steps.length-1?
      op[0]==='throw'?integer(op[1]):op[0]==='return-method'&&method(op[1]):
      op[0]==='observe'&&argument(op[1])))
}

export function ownedThenableRejection(plan){
  const kind=ownedThenableKind(plan),slot=plan[1]
  if(kind==='noncallable')return false
  if(kind==='accessor'&&slot[1].at(-1)[0]==='throw')return true
  const body=kind==='accessor'?slot[1].at(-1)[1]:slot
  const [first,value]=body.find(([tag])=>tag!=='observe')
  return first==='resolve-nested'?ownedThenableRejection(value):first!=='resolve'
}

// Get("then") is synchronous and has three possible outcomes. Only the
// callable result schedules an invocation job. Both the receiver and the
// saved target are machine-owned and never become public values.
export function resolveOwnedThenable(plan, observe, propertyVariants=false, nested=false) {
  if(!validOwnedThenable(plan,propertyVariants,nested))throw Error('Invalid owned thenable program')
  const [value,slot]=structuredClone(plan),kind=ownedThenableKind(plan)
  const receiver=Object.freeze({value})
  const descriptor=kind==='accessor'?{kind:'accessor',holder:receiver,getter:slot[1]}:
    {kind:'data',value:kind==='noncallable'?slot[1]:Object.freeze(slot)}
  const abrupt={}
  let rejection
  function invokeGetter(holder,origin,_key,steps){
    if(holder!==receiver||origin!==receiver)throw Error('Invalid owner for then getter')
    for(const [tag,arg] of steps){
      if(tag==='observe')observe(arg==='this-value'?origin.value:arg)
      else if(tag==='throw'){rejection=arg;throw abrupt}
      else return Object.freeze(arg)
    }
  }
  try{
    const target=readResolvedOwnedDescriptor(descriptor,receiver,'then',invokeGetter)
    return Array.isArray(target)?{kind:'invoke',reference:{receiver,target}}:{kind:'value',receiver}
  }catch(error){
    if(error!==abrupt)throw error
    return {kind:'reject',scalar:rejection}
  }
}

// Resolve, Reject, and abrupt completion use the same one-shot cell.
function ownedResolvingFunctions(adopt){
  let completion,alreadyResolved=false
  const accept=operation=>{
    if(alreadyResolved)return
    alreadyResolved=true
    completion=operation()
  }
  return {
    resolve:scalar=>accept(()=>({fulfilled:true,scalar})),
    reject:scalar=>accept(()=>({fulfilled:false,scalar})),
    resolveNested:plan=>accept(()=>{
      if(!adopt)throw Error('Owned nested resolver not enabled')
      return adopt(plan)
    }),
    result(){
      if(!completion)throw Error('Owned resolving function did not settle')
      return completion
    },
  }
}
function runResolvingBody(body,{resolve,reject,resolveNested},observe,receiver){
  for(const [tag,value] of body){
    const scalar=value==='this-value'?receiver.value:value
    if(tag==='observe')observe(scalar)
    else if(tag==='resolve')resolve(scalar)
    else if(tag==='reject')reject(scalar)
    else if(tag==='resolve-nested')resolveNested(value)
    else {reject(scalar);break}
  }
}
export const validOwnedPromiseExecutor=body=>method(body)&&body.every(([,value])=>integer(value))
export function ownedExecutorInitialOutcome(body){
  const [kind,scalar]=body.find(([tag])=>tag!=='observe')
  return [kind==='resolve',scalar]
}
export function runOwnedPromiseExecutor(body,observe){
  if(!validOwnedPromiseExecutor(body))throw Error('Invalid owned Promise executor')
  const resolver=ownedResolvingFunctions()
  runResolvingBody(body,resolver,observe)
  return resolver.result()
}

const validOwnedAsyncCatch=handler=>Array.isArray(handler)&&handler.length===4&&handler[0]==='catch'&&
  ['return','return-await'].includes(handler[1])&&integer(handler[2])&&integer(handler[3])
export const validOwnedAsyncReturn=plan=>Array.isArray(plan)&&[2,3].includes(plan.length)&&Array.isArray(plan[0])&&plan[0].length<=3&&
  Array.from(plan[0]).every(integer)&&validOwnedThenable(plan[1],true)&&ownedThenableKind(plan[1])!=='noncallable'&&
  (plan.length===2||validOwnedAsyncCatch(plan[2]))
export const ownedAsyncCatchFrame=plan=>plan[2]?.[1]==='return-await'?plan[2]:null
function ownedAsyncThenableOutcome(thenable){
  const [receiver,slot]=thenable,accessor=ownedThenableKind(thenable)==='accessor'
  if(accessor&&slot[1].at(-1)[0]==='throw')return [false,slot[1].at(-1)[1]]
  const [tag,value]=(accessor?slot[1].at(-1)[1]:slot).find(([name])=>name!=='observe')
  return [tag==='resolve',value==='this-value'?receiver:value]
}
export function ownedAsyncReturnInitialOutcome(plan){
  const [fulfilled,value]=ownedAsyncThenableOutcome(plan[1]),handler=ownedAsyncCatchFrame(plan)
  return !fulfilled&&handler?[true,value+handler[3]]:[fulfilled,value]
}
export function resumeOwnedAsyncCatch(handler,fulfilled,scalar,observe){
  if(!validOwnedAsyncCatch(handler)||handler[1]!=='return-await')throw Error('Invalid owned async return frame')
  const completion=fulfilled?returnCompletion(scalar):throwCompletion({value:scalar})
  const caught=selectCatchValue(completion,c=>c.kind==='throw')
  if(!caught)return {fulfilled,scalar}
  observe(handler[2])
  return {fulfilled:true,scalar:caught.value+handler[3]}
}
export function runOwnedAsyncReturn(plan,observe,onReturn){
  if(!validOwnedAsyncReturn(plan))throw Error('Invalid private async return')
  const [prefix,thenable]=plan
  for(const value of prefix)observe(value)
  onReturn()
  return resolveOwnedThenable(thenable,observe,true)
}

export function invokeOwnedThenable(reference,observe,adopt){
  const resolver=ownedResolvingFunctions(adopt)
  reduceOwnedMemberCall({
    reference:()=>ownedExpressionValue(reference),
    argument:ownedExpressionValue,
    isCallable:chosen=>chosen===reference.target,
    invoke:(body,[resolve,reject],receiver)=>
      runResolvingBody(body,{resolve,reject,resolveNested:resolver.resolveNested},observe,receiver),
  },[resolver.resolve,resolver.reject])
  return resolver.result()
}
