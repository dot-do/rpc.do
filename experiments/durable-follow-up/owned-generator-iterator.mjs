import {controlFormat, startGenerator, stepGenerator} from './portable-generator.mjs'
import {throwCompletion} from './language-completion.mjs'
import {selectIteratorCloseCompletion} from './owned-iterator.mjs'

// Decoder deliberately admits less than the shared Values generator. In
// this slice controls cannot be read by source, so the Values control
// protocol's null placeholder stands for an unobservable absent input.
const integer = v => Number.isInteger(v) && v >= 0 && v <= 999
const tuple = (v,n) => Array.isArray(v) && v.length === n &&
  Array.from({length:n}, (_,i)=>Object.hasOwn(v,i)).every(Boolean)
export const ownedGeneratorInput = integer
export function validOwnedGeneratorPlan(plan) {
  if (!plan || Object.keys(plan).sort().join() !== 'code,format' ||
    plan.format !== 'portable-generator/1' || !tuple(plan.code,3)) return false
  const term = (t,d=0) => d <= 4 &&
    (tuple(t,1) && t[0]==='cell' || tuple(t,2) && t[0]==='value' && integer(t[1]) ||
     tuple(t,3) && t[0]==='+' && term(t[1],d+1) && term(t[2],d+1))
  return plan.code.every((row,i) => i===2 ? tuple(row,2) && row[0]==='return' && term(row[1]) :
    tuple(row,3) && row[0]==='yield' && term(row[1]) && row[2]===false)
}

export function openOwnedGeneratorIterator(plan,input,{observe,effect}) {
  if (!validOwnedGeneratorPlan(plan) || !ownedGeneratorInput(input)) throw Error('Invalid owned generator plan')
  let state = startGenerator(plan,input), done = false
  effect('open',state.frame)
  function send(kind) {
    const before = state.observations.length, previous = state.frame.status
    const next = stepGenerator(plan,state,{format:controlFormat,kind,step:state.journal.length,value:null})
    state = next.state
    effect(kind,state.frame,previous)
    for (const observation of state.observations.slice(before)) observe(observation)
    done = next.result.done
    return Object.hasOwn(next.result,'throw') ?
      throwCompletion({reason:'number',value:next.result.throw,origin:{kind:'owned-generator',phase:kind}}) : next.result
  }
  return {
    next: () => done ? {done:true,value:undefined} : send('next'),
    close(pending) {
      if (done) return pending
      // The loop issues one return, not throw and not next. A generator
      // that yields in finally would be a different, nonterminal close.
      const result = send('return')
      if (result.kind !== 'throw' && !result.done) throw Error('Yielding generator cleanup outside owned profile')
      return selectIteratorCloseCompletion(pending,result.kind==='throw' ? result : {kind:'normal'})
    },
  }
}
