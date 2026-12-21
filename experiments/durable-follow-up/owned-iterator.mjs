import { returnCompletion, throwCompletion } from './language-completion.mjs'

const tuple = (x, n) => Array.isArray(x) && x.length === n &&
  Array.from({length:n}, (_,i)=>Object.hasOwn(x,i)).every(Boolean)
const integer = x => Number.isInteger(x) && x >= 0 && x <= 999

export function validOwnedIterator(plan, asynchronous=false, fromSync=false) {
  if (!tuple(plan, 3) || !integer(plan[0])) return false
  const value = v => tuple(v, 1) && v[0] === 'counter' ||
    tuple(v, 2) && (v[0] === 'number' || v[0] === 'counter-add') && integer(v[1])
  let budget = 24, nextAwaits=0, returnAwaits=0, promisedYields=0, rejectsValue=false, rejectsReturn=false, throwsReturn=false
  const block = (ops, depth, isNext) => {
    if (!Array.isArray(ops) || ops.length < 1 || ops.length > 8 || depth > 2) return false
    let exits = false
    for (const op of ops) {
      if (exits || --budget < 0 || !Array.isArray(op)) return false
      const [tag, a, b, c, d] = op
      if(tag==='intrinsic-await'){
        if(!asynchronous||depth||!tuple(op,3)||typeof a!=='boolean'||!integer(b)||
          (isNext?++nextAwaits:++returnAwaits)>1)return false
        continue
      }
      if ((tag === 'set-counter' || tag === 'observe') && tuple(op, 2) && value(a)) continue
      if (tag === 'if-equal' && tuple(op, 5) && value(a) && value(b)) {
        const yes = block(c, depth + 1, isNext)
        const no = d === null ? 'fall-through' : block(d, depth + 1, isNext)
        if (!yes || !no) return false
        exits = yes === 'exit' && no === 'exit'
        continue
      }
      if(fromSync&&(tag==='yield-promise'||tag==='return-promise')){
        if((tag==='yield-promise')!==isNext||!tuple(op,3)||typeof a!=='boolean'||!value(b))return false
        if(isNext){promisedYields++;rejectsValue||=!a}
        else rejectsReturn||=!a
        exits=true
        continue
      }
      if(fromSync&&tag==='throw'){
        if(isNext)return false
        throwsReturn=true
      }
      if (tag === 'throw' && tuple(op, 2) && value(a) ||
        isNext && (tag === 'done' && tuple(op, 1) || tag === 'yield' && (tuple(op, 1) || tuple(op, 2) && value(a))) ||
        !isNext && tag === 'return-object' && tuple(op, 1)) { exits = true; continue }
      return false
    }
    return exits ? 'exit' : 'fall-through'
  }
  return block(plan[1], 0, true) === 'exit' && block(plan[2], 0, false) === 'exit' &&
    (!asynchronous||nextAwaits===1&&returnAwaits===1) &&
    (!fromSync||promisedYields>0&&!(rejectsValue&&(rejectsReturn||throwsReturn)))
}

// IteratorClose precedence from ECMA-262 §7.4.11, same rule as the Values
// owned customIteratorClose transition (e1cdff1). The call still takes
// place when pending is a throw, but its completion cannot mask that throw.
export const selectIteratorCloseCompletion = (pending, returned) =>
  pending.kind === 'throw' || returned.kind !== 'throw' ? pending : returned

function ownedIteratorMachine(seed,observe){
  let counter=seed
  const val = ([op, n]) => op === 'counter' ? counter : op === 'number' ? n : checkedCounter(counter + n)
  function checkedCounter(n) {
    if (!integer(n)) throw Error('Owned iterator counter capacity exceeded')
    return n
  }
  function run(body, phase) {
    for (const [op, a, b, c, d] of body) {
      if (op === 'if-equal') {
        const result = val(a) === val(b) ? run(c, phase) : d && run(d, phase)
        if (result) return result
      } else if (op === 'observe') observe(val(a))
      else if (op === 'set-counter') counter = val(a)
      else if (op === 'throw') return throwCompletion({reason:'number',value:val(a),origin:{kind:'owned-iterator',phase}})
      else if (op === 'done') return returnCompletion({done:true,value:undefined})
      else if (op === 'yield') return returnCompletion({done:false,value:a ? val(a) : undefined})
      else if (op === 'return-object') return returnCompletion({})
      else if(op==='yield-promise'||op==='return-promise')
        return returnCompletion({done:op==='return-promise',value:{kind:'intrinsic-promise',fulfilled:a,value:val(b)}})
      else throw Error('Unknown owned iterator operation')
    }
  }
  return {run}
}

export function openOwnedIterator(plan, { observe, effect }, fromSync=false) {
  if (!validOwnedIterator(plan,false,fromSync)) throw Error('Invalid owned IteratorRecord plan')
  const {run}=ownedIteratorMachine(plan[0],observe)
  let done=false
  effect('open')
  // The next method is captured once per invocation; the admitted return
  // method is immutable and looked up at close. The record stays private.
  const nextMethod = plan[1]
  function returnResult(){
    if(done)return returnCompletion({done:true,value:undefined})
    done=true
    effect('return')
    return run(plan[2],'return')
  }
  return {
    next() {
      if (done) return {done:true,value:undefined}
      effect('next')
      const completion = run(nextMethod,'next')
      if (completion.kind === 'throw') { done = true; return completion }
      if (completion.value.done) done = true
      return completion.value
    },
    close(pending) {
      return done?pending:selectIteratorCloseCompletion(pending,returnResult())
    },
    ...(fromSync?{returnResult}:{}),
  }
}

// Method entry and resumption use the ordinary private iterator machine.
// The outer async consumer, not this adapter, owns Promise reaction turns.
export function openOwnedAsyncIterator(plan,{observe,effect}){
  if(!validOwnedIterator(plan,true))throw Error('Invalid owned async IteratorRecord plan')
  const {run}=ownedIteratorMachine(plan[0],observe)
  let frame,closed=false
  effect('open')
  function drive(){
    while(frame.pc<frame.ops.length){
      const op=frame.ops[frame.pc++]
      if(op[0]==='intrinsic-await'){
        frame.await={fulfilled:op[1],value:op[2]}
        return {kind:'intrinsic-await'}
      }
      const completion=run([op],frame.method)
      if(completion){
        if(frame.method==='return'||completion.kind==='throw'||completion.value?.done)closed=true
        frame=null
        return {kind:'settled',completion}
      }
    }
    throw Error('Owned async iterator method did not complete')
  }
  return {
    request(method){
      if(frame||closed||!['next','return'].includes(method))throw Error('Inactive owned async iterator method')
      effect(method)
      frame={method,pc:0,ops:plan[method==='next'?1:2]}
      return drive()
    },
    reaction(){
      if(!frame?.await)throw Error('Inactive owned async iterator await')
      const {fulfilled,value}=frame.await
      delete frame.await
      if(!fulfilled){
        const phase=frame.method
        frame=null;closed=true
        return {kind:'settled',completion:throwCompletion({reason:'number',value,origin:{kind:'owned-async-iterator',phase}})}
      }
      return drive()
    },
  }
}
