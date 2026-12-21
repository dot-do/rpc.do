import assert from 'node:assert/strict'
import { test } from 'node:test'
import { eventFormat, lowerAsyncGenerator, startAsyncGenerator, stepAsyncGenerator } from './portable-async-generator.mjs'
const source="export async function* run(cell){try{cell=await pause('load'); yield cell; cell=yield cell+1; return cell;}finally{observe(cell);}}"
const clone=v=>JSON.parse(JSON.stringify(v))
const event=(kind,fields={})=>({format:eventFormat,kind,...fields})

test('async generator queues competing next requests without stealing fixture or settlement',async()=>{
  const plan=clone(lowerAsyncGenerator(source))
  const observations=[]
  let resolve
  const wait=new Promise(r=>{resolve=r})
  async function* native(cell){try{cell=await wait;yield cell;cell=yield cell+1;return cell}finally{observations.push(cell)}}
  const reference=native(1)
  const completed=[]
  const first=reference.next(90).then(result=>completed.push({id:0,...result}))
  const second=reference.next(91).then(result=>completed.push({id:1,...result}))
  await Promise.resolve()
  assert.deepEqual(completed,[])
  let state=startAsyncGenerator(plan,1)
  const step=(kind,fields)=>{const next=stepAsyncGenerator(plan,clone(state),event(kind,fields));state=next.state;return next}
  step('next',{id:0,value:90})
  assert.deepEqual(step('tick').request,{step:0,label:'load'})
  step('next',{id:1,value:91})
  assert.deepEqual(state.results,[])
  assert.throws(()=>stepAsyncGenerator(plan,clone(state),event('next',{id:2,value:92})),/Outside/)
  const bad=clone(state);bad.queue.reverse()
  assert.throws(()=>stepAsyncGenerator(plan,bad,event('fixture-resolve',{step:0,value:5})),/Outside/)
  step('fixture-resolve',{step:0,value:5})
  assert.throws(()=>stepAsyncGenerator(plan,clone(state),event('fixture-resolve',{step:0,value:6})),/Outside/)
  step('tick');assert.equal(state.jobs[0].kind,'yield-reaction')
  step('tick');assert.equal(state.results.length,0)
  step('tick');assert.deepEqual(state.results,[{id:0,done:false,value:5}])
  while(state.jobs.length)step('tick')
  resolve(5)
  await Promise.all([first,second])
  assert.deepEqual(state.results,completed)
  step('next',{id:2,value:7})
  while(state.jobs.length)step('tick')
  assert.deepEqual(state.results[2],{id:2,...await reference.next(7)})
  step('next',{id:3,value:8})
  while(state.jobs.length)step('tick')
  assert.deepEqual(await reference.next(8),{done:true,value:undefined})
  assert.deepEqual(state.results[3],{id:3,done:true,value:{kind:'undefined'}})
  assert.deepEqual(state.observations,observations)
  for(const excluded of [source.replace("pause('load')",'Promise.resolve(cell)'),source.replace('yield cell','yield* cell')])
    assert.throws(()=>lowerAsyncGenerator(excluded),/Outside/)
})
