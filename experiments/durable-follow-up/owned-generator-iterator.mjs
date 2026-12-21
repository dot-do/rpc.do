import {controlFormat, generatorControlFormatV2, generatorPlanFormatV2, generatorUndefined, isGeneratorUndefined, startGenerator, stepGenerator} from './portable-generator.mjs'
import {throwCompletion} from './language-completion.mjs'
import {selectIteratorCloseCompletion} from './owned-iterator.mjs'

// Decoder deliberately admits less than the shared Values generator. /27
// cannot observe control payloads; /28 preserves tagged undefined separately
// from null and only admits identity/literal terms after a mixed scalar resume.
const integer = v => Number.isInteger(v) && v >= 0 && v <= 999
const tuple = (v,n) => Array.isArray(v) && v.length === n &&
  Array.from({length:n}, (_,i)=>Object.hasOwn(v,i)).every(Boolean)
export const ownedGeneratorInput = integer
export const ownedGeneratorValue = v => v === null || integer(v) || isGeneratorUndefined(v)
export const ownedGeneratorRequestLimit = 8
export function validOwnedGeneratorPlan(plan,direct=false) {
  if (!plan || Object.keys(plan).sort().join() !== 'code,format' ||
    plan.format !== (direct ? generatorPlanFormatV2 : 'portable-generator/1') || !tuple(plan.code,3)) return false
  const term = (t,d=0) => d <= 4 &&
    (tuple(t,1) && t[0]==='cell' || tuple(t,2) && t[0]==='value' && integer(t[1]) ||
     !direct && tuple(t,3) && t[0]==='+' && term(t[1],d+1) && term(t[2],d+1))
  return plan.code.every((row,i) => i===2 ? tuple(row,2) && row[0]==='return' && term(row[1]) :
    tuple(row,3) && row[0]==='yield' && term(row[1]) && (direct ? typeof row[2]==='boolean' : row[2]===false))
}

export function openOwnedGeneratorIterator(plan,input,{observe,effect}) {
  const direct = plan?.format === generatorPlanFormatV2
  if (!validOwnedGeneratorPlan(plan,direct) || !ownedGeneratorInput(input)) throw Error('Invalid owned generator plan')
  let state = startGenerator(plan,input), done = false, requests=0
  const decode = value => direct && isGeneratorUndefined(value) ? undefined : value
  effect('open',state.frame)
  function send(kind, value = direct ? generatorUndefined : null) {
    if (direct && (++requests > ownedGeneratorRequestLimit || !ownedGeneratorValue(value)))
      throw Error('Owned generator request outside declared bounds')
    const before = state.observations.length, previous = state.frame.status
    const next = stepGenerator(plan,state,{format:direct?generatorControlFormatV2:controlFormat,kind,step:state.journal.length,value})
    state = next.state
    effect(kind,state.frame,previous)
    for (const observation of state.observations.slice(before)) observe(decode(observation))
    done = next.result.done
    return Object.hasOwn(next.result,'throw') ?
      throwCompletion({reason:'number',value:next.result.throw,origin:{kind:'owned-generator',phase:kind}}) : direct ? {done:next.result.done,value:decode(next.result.value)} : next.result
  }
  return {
    ...(direct ? { request: send } : {}),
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
