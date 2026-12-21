import { ownedExpressionValue, reduceOwnedMemberCall } from './owned-member-call.mjs'

const integer = n => Number.isSafeInteger(n) && n >= 0 && n <= 9999
export function validOwnedThenable(plan) {
  return Array.isArray(plan) && plan.length === 2 && integer(plan[0]) &&
    Array.isArray(plan[1]) && plan[1].length > 0 && plan[1].length <= 6 &&
    Array.from(plan[1]).every(op => {
      if(!Array.isArray(op)||op.length!==2)return false
      const [tag,value]=op
      return (tag === 'throw' ? integer(value) : ['observe','resolve','reject'].includes(tag) && (value === 'this-value' || integer(value)))
    }) &&
    plan[1].some(([tag]) => ['throw','resolve','reject'].includes(tag))
}

export const ownedThenableRejection = ([,body]) => body.find(([tag])=>tag!=='observe')[0]!=='resolve'

// One private inert receiver and one statically guaranteed own data method.
// ResolvePromise performs Get("then") before it enqueues the call. Neither
// the saved reference nor a resolver is serializable/public.
export function captureOwnedThenable(plan) {
  if(!validOwnedThenable(plan))throw Error('Invalid owned thenable program')
  const [value,body]=structuredClone(plan)
  const receiver=Object.freeze({value})
  const target=Object.freeze(body)
  return {receiver,target}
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
