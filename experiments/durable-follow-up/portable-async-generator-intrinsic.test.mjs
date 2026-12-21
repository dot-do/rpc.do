import assert from 'node:assert/strict'
import {test} from 'node:test'
import {eventFormat, intrinsicAsyncGeneratorFormat, completingAsyncGeneratorFormat, queuedIntrinsicAsyncGeneratorFormat, startAsyncGenerator, stepAsyncGenerator} from './portable-async-generator.mjs'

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

test('natural async return has its own await reaction and settles only after one finally',()=>{
  const plan={format:completingAsyncGeneratorFormat,code:[
    ['intrinsic-await',4],['yield',['cell'],false],['yield',['+', ['cell'], ['value',1]],false],['return',['value',8]],
  ]}
  let state=startAsyncGenerator(plan,9)
  const apply=(kind,fields={})=>{state=stepAsyncGenerator(plan,state,{format:eventFormat,kind,...fields}).state}
  const next=id=>{apply('next',{id,value:0});apply('tick')}
  next(0);apply('intrinsic-reaction');apply('tick');apply('tick');apply('tick')
  next(1);apply('tick');apply('tick')
  assert.deepEqual(state.results,[{id:0,done:false,value:4},{id:1,done:false,value:5}])
  next(2)
  assert.equal(state.frame.status,'return-pending')
  assert.deepEqual(state.jobs,[{kind:'natural-return-reaction',id:2,value:8}])
  assert.deepEqual(state.observations,[])
  apply('tick')
  assert.deepEqual(state.observations,[4])
  assert.equal(state.results.length,2)
  apply('tick')
  assert.deepEqual(state.results[2],{id:2,done:true,value:8})
  next(3);apply('tick')
  assert.deepEqual(state.results[3],{id:3,done:true,value:{kind:'undefined'}})
  assert.deepEqual(state.observations,[4])
})

test('queued intrinsic kernel separates three pending controls from ordered settlements and closes once',()=>{
  const plan={format:queuedIntrinsicAsyncGeneratorFormat,code:[
    ['intrinsic-await',4],['yield',['cell'],false],['yield',['+', ['cell'], ['value',1]],false],['return',['value',8]],
  ]}
  let state=startAsyncGenerator(plan,9)
  const apply=(kind,fields={})=>{state=stepAsyncGenerator(plan,state,{format:eventFormat,kind,...fields}).state}
  apply('next',{id:0,value:90});apply('tick')
  apply('return',{id:1,value:23});apply('next',{id:2,value:88})
  assert.equal(state.queue.length,3)
  assert.deepEqual(state.results,[])
  assert.equal(state.frame.status,'await')
  assert.throws(()=>apply('next',{id:3,value:0}),/Outside/)
  apply('intrinsic-reaction');apply('tick');apply('tick');apply('tick')
  assert.deepEqual(state.results,[{id:0,done:false,value:4}])
  apply('tick');apply('tick')
  assert.deepEqual(state.results[1],{id:1,done:true,value:23})
  apply('tick');apply('tick')
  assert.deepEqual(state.results[2],{id:2,done:true,value:{kind:'undefined'}})
  assert.deepEqual(state.observations,[4])
})
