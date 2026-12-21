import { ownedExpressionValue, reduceOwnedMemberCall } from './owned-member-call.mjs'

import { readResolvedOwnedDescriptor } from './owned-ordinary-get.mjs'

const integer = n => Number.isSafeInteger(n) && n >= 0 && n <= 9999
const argument = v => v==='this-value'||integer(v)
const pair = op => Array.isArray(op)&&op.length===2
const method = ops => Array.isArray(ops)&&ops.length>0&&ops.length<=6&&
  Array.from(ops).every(op => pair(op)&&(op[0]==='throw'?integer(op[1]):
    ['observe','resolve','reject'].includes(op[0])&&argument(op[1])))&&ops.some(([tag])=>tag!=='observe')
export const ownedThenableKind = ([,slot]) => slot?.[0]==='get-then'?'accessor':
  slot?.[0]==='noncallable'?'noncallable':'method'
export function validOwnedThenable(plan, propertyVariants=false) {
  if(!pair(plan)||!integer(plan[0]))return false
  const slot=plan[1],kind=ownedThenableKind(plan)
  if(kind==='method')return method(slot)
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
  return body.find(([tag])=>tag!=='observe')[0]!=='resolve'
}

// Get("then") is synchronous and has three possible outcomes. Only the
// callable result schedules an invocation job. Both the receiver and the
// saved target are machine-owned and never become public values.
export function resolveOwnedThenable(plan, observe, propertyVariants=false) {
  if(!validOwnedThenable(plan,propertyVariants))throw Error('Invalid owned thenable program')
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

export function invokeOwnedThenable(reference, observe) {
  // All Resolve / Reject operations for this job share [[AlreadyResolved]].
  // A throw calls the same Reject resolving function, not a new settlement.
  let completion
  const settle = (fulfilled,scalar) => { completion ??= {fulfilled,scalar} }
  reduceOwnedMemberCall({
    reference: () => ownedExpressionValue(reference),
    argument: ownedExpressionValue,
    isCallable: chosen => chosen === reference.target,
    invoke: (body,[resolve,reject],receiver) => {
      for(const [tag,value] of body){
        const scalar = value === 'this-value' ? receiver.value : value
        if(tag === 'observe')observe(scalar)
        else if(tag === 'resolve')resolve(scalar)
        else if(tag === 'reject')reject(scalar)
        else {reject(scalar);break}
      }
    },
  },[scalar=>settle(true,scalar),scalar=>settle(false,scalar)])
  if(!completion)throw Error('Owned thenable did not settle')
  return completion
}
