import { eventFormat, intrinsicAsyncGeneratorFormat, startAsyncGenerator, stepAsyncGenerator } from './portable-async-generator.mjs'
import { controlCompletion } from './language-completion.mjs'

const n = v => Number.isInteger(v) && v >= 0 && v <= 999
const tuple = (v,k) => Array.isArray(v) && v.length===k &&
  Array.from({length:k},(_,i)=>Object.hasOwn(v,i)).every(Boolean)
export function validOwnedAsyncGenerator(plan) {
  const term = (x,d=0) => d<=4 && (tuple(x,1)&&x[0]==='cell' ||
    tuple(x,2)&&x[0]==='value'&&n(x[1]) || tuple(x,3)&&x[0]==='+'&&term(x[1],d+1)&&term(x[2],d+1))
  return plan && Object.keys(plan).sort().join()==='code,format' &&
    plan.format===intrinsicAsyncGeneratorFormat && tuple(plan.code,4) && plan.code.every((row,i) => {
      if(!tuple(row,i===0||i===3?2:3))return false
      const [op,a,b]=row
      return i===0 ? op==='intrinsic-await' && n(a) : i===3 ? op==='return'&&term(a) : op==='yield'&&term(a)&&b===false
    })
}
export const asyncPulseValues = values => Array.isArray(values) && values.length>=1 && values.length<=8 &&
  Array.from(values).every(n)
export const validOwnedAsyncHead = (head, isGenerator) => tuple(head,3) && head[0]==='generator-call' && isGenerator(head[1]) && n(head[2])
export const validOwnedEarlyAsyncBody = (body, general) => general(body) && body.length>=2 &&
  body.slice(0,-1).every(([op])=>op==='observe') && ['break','throw'].includes(body.at(-1)[0])

// Link-time work schedules only internal turns. Values state machine steps
// that merely settle or accept an already granted intrinsic dependency are
// bookkeeping inside the current turn, not additional Promise reactions.
export function createOwnedAsyncLoop(plan,input,{ enqueue, observe, signal, body, complete }) {
  if (!validOwnedAsyncGenerator(plan) || !n(input)) throw Error('Invalid owned async generator')
  let state=startAsyncGenerator(plan,input), pending=controlCompletion('break'), expected=null
  const schedule=kind => {
    if(expected) throw Error('An owned generator job is already queued')
    expected=kind
    enqueue(kind)
  }
  const event=(kind,fields={})=>{
    const prior=state.observations.length
    state=stepAsyncGenerator(plan,state,{format:eventFormat,kind,...fields}).state
    for(const value of state.observations.slice(prior)) observe(value)
  }
  const settle=()=>{
    event('tick')
    schedule('consumer')
  }
  return {
    start(){
      event('next',{id:0,value:0})
      event('tick') // native next enters to the first await in this turn
      schedule('intrinsic')
    },
    turn(kind){
      if(kind!==expected)throw Error('Stale owned generator turn')
      expected=null
      signal(kind,state.frame.status)
      if(kind==='intrinsic'){
        event('intrinsic-reaction')
        event('tick')
        schedule('yield')
      } else if(kind==='yield'){
        event('tick')
        settle()
      } else if(kind==='consumer'){
        const ready=state.results.at(-1)
        if(ready.id===1){ complete(pending); return }
        if(ready.id!==0||ready.done)throw Error('Expected first owned async yield')
        pending=body(ready.value)
        if(pending.kind!=='break'&&pending.kind!=='throw')throw Error('Expected admitted early async close')
        event('return',{id:1,value:0}) // completion value is ignored by AsyncIteratorClose
        schedule('return-await')
      } else if(kind==='return-await'){
        event('tick')
        settle()
      } else throw Error('Unknown owned generator turn')
    },
  }
}
