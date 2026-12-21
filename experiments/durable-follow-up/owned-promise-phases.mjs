import { invokeOwnedThenable, resumeOwnedAsyncCatch } from './owned-thenable.mjs'

// Private phase cells keyed by the live evaluator owner and slot. This
// reducer never registers jobs or observes source itself. An adapter
// decides which internal job consumes each returned action.
export function createOwnedPromisePhases() {
  const live=new WeakMap()
  const state=owner=>{
    if(!live.has(owner))live.set(owner,new Map())
    return live.get(owner)
  }
  function remember(owner,slot,fields){
    const cells=state(owner), current=cells.get(slot)
    if(current&&Object.keys(fields).some(key=>Object.hasOwn(current,key)))throw Error('Owned promise phase already occupied')
    cells.set(slot,{...current,...fields})
  }
  function take(owner,slot,key){
    const cells=live.get(owner),current=cells?.get(slot)
    if(!current||!Object.hasOwn(current,key))return undefined
    const value=current[key]
    delete current[key]
    if(!Object.keys(current).length)cells.delete(slot)
    return value
  }
  function route(owner,slot,completion){
    return live.get(owner)?.get(slot)?.frame?{kind:'resume',...completion}:{kind:'settled',...completion}
  }
  function capture(owner,slot,outcome,frame){
    if(frame)remember(owner,slot,{frame})
    if(outcome.kind==='invoke'){
      remember(owner,slot,{reference:outcome.reference})
      return {kind:'invoke'}
    }
    if(outcome.kind==='reject')return route(owner,slot,{fulfilled:false,scalar:outcome.scalar})
    if(outcome.kind!=='value'||frame)throw Error('Unexpected owned Promise resolution result')
    remember(owner,slot,{object:outcome.receiver})
    return {kind:'object-resume'}
  }
  function invoke(owner,slot,observe,adopt){
    const reference=take(owner,slot,'reference')
    if(!reference)throw Error('Owned Promise adoption lost its captured method')
    const result=invokeOwnedThenable(reference,observe,adopt)
    return result.kind==='adopting'?result:route(owner,slot,result)
  }
  function resume(owner,slot,fulfilled,scalar,observe){
    const frame=take(owner,slot,'frame')
    if(!frame)throw Error('Owned Promise return lost its active frame')
    return resumeOwnedAsyncCatch(frame,fulfilled,scalar,observe)
  }
  function project(owner,slot,scalar){
    const value=take(owner,slot,'object')
    return value===undefined?scalar:value.value
  }
  function pendingCatchSlots(owner){
    return [...(live.get(owner)??[])].filter(([,cell])=>cell.frame).map(([slot])=>slot)
  }
  return {capture,invoke,resume,project,pendingCatchSlots}
}
