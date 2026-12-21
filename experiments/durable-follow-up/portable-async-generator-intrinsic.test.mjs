import assert from 'node:assert/strict'
import {test} from 'node:test'
import {eventFormat, intrinsicAsyncGeneratorFormat, startAsyncGenerator, stepAsyncGenerator} from './portable-async-generator.mjs'

test('intrinsic async generator requires no receipt and derives its only await payload from lowered plan data',()=>{
  const plan={format:intrinsicAsyncGeneratorFormat,code:[['intrinsic-await',4],['yield',['cell'],false],['return',['cell']]]}
  const event=(kind,fields={})=>({format:eventFormat,kind,...fields})
  let state=startAsyncGenerator(plan,9)
  assert.equal(state.format,'portable-async-generator-state/2')
  state=stepAsyncGenerator(plan,state,event('next',{id:0,value:0})).state
  const parked=stepAsyncGenerator(plan,state,event('tick'))
  assert.equal(parked.request,null)
  assert.equal(parked.state.frame.status,'await')
  assert.throws(()=>stepAsyncGenerator(plan,parked.state,event('fixture-resolve',{step:0,value:99})),/Outside/)
  assert.throws(()=>stepAsyncGenerator(plan,parked.state,event('intrinsic-reaction',{value:99})),/Outside/)
  state=stepAsyncGenerator(plan,parked.state,event('intrinsic-reaction')).state
  for(let i=0;i<3;i++)state=stepAsyncGenerator(plan,state,event('tick')).state
  assert.deepEqual(state.results,[{id:0,done:false,value:4}])
})
