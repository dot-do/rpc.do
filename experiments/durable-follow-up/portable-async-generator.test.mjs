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

test('fixture rejection settles the first request and never poisons the queued next',async()=>{
  const plan=clone(lowerAsyncGenerator(source))
  const tape=[]
  let reject
  const awaited=new Promise((_,r)=>{reject=r})
  async function* native(cell){try{cell=await awaited;yield cell;return cell}finally{tape.push(cell)}}
  const reference=native(4)
  const actual=[]
  const requests=[
    reference.next(0).then(r=>actual.push({id:0,...r}),error=>actual.push({id:0,done:true,throw:error})),
    reference.next(9).then(r=>actual.push({id:1,...r,value:r.value===undefined?{kind:'undefined'}:r.value})),
  ]
  let state=startAsyncGenerator(plan,4)
  const step=(kind,fields)=>{const next=stepAsyncGenerator(plan,clone(state),event(kind,fields));state=next.state;return next}
  step('next',{id:0,value:0});step('tick');step('next',{id:1,value:9})
  step('fixture-reject',{step:0,value:'fail'})
  const forged=clone(state);delete forged.jobs[0].abrupt
  assert.throws(()=>stepAsyncGenerator(plan,forged,event('tick')),/Outside/)
  step('tick');assert.deepEqual(state.results,[])
  step('tick');assert.deepEqual(state.results,[{id:0,done:true,throw:'fail'}])
  while(state.jobs.length)step('tick')
  reject('fail');await Promise.all(requests)
  assert.deepEqual(state.results,actual)
  assert.deepEqual(state.observations,tape)
})

test('queued return follows the active next and only then executes finally',async()=>{
  const plan=clone(lowerAsyncGenerator(source))
  const tape=[]
  let resolve
  const wait=new Promise(r=>{resolve=r})
  async function* native(cell){try{cell=await wait;yield cell;return cell}finally{tape.push(cell)}}
  const reference=native(4),results=[]
  const first=reference.next(0).then(r=>results.push({id:0,...r}))
  const second=reference.return(19).then(r=>results.push({id:1,...r}))
  let state=startAsyncGenerator(plan,4)
  const step=(kind,fields)=>{const next=stepAsyncGenerator(plan,clone(state),event(kind,fields));state=next.state;return next}
  step('next',{id:0,value:0});step('tick');step('return',{id:1,value:19})
  step('fixture-resolve',{step:0,value:8})
  step('tick');step('tick');step('tick')
  assert.deepEqual(state.results,[{id:0,done:false,value:8}])
  assert.deepEqual(state.observations,[])
  step('tick');assert.deepEqual(state.observations,[8]);assert.equal(state.results.length,1)
  step('tick')
  resolve(8);await Promise.all([first,second])
  assert.deepEqual(state.results,results)
  assert.deepEqual(state.observations,tape)
  let unstarted=startAsyncGenerator(plan,4)
  unstarted=stepAsyncGenerator(plan,unstarted,event('return',{id:0,value:1})).state
  while(unstarted.jobs.length)unstarted=stepAsyncGenerator(plan,unstarted,event('tick')).state
  assert.deepEqual(unstarted.observations,[])
})

test('source catch can yield either fixture rejection or a later queued throw without swapping owners',async()=>{
  const authored=source.replace('}finally','}catch(error){cell=yield error;return cell+1;}finally')
  const plan=clone(lowerAsyncGenerator(authored))
  for(const origin of ['fixture','queued']){
    const observed=[],settled=[]
    let resolve,reject
    const wait=new Promise((yes,no)=>{resolve=yes;reject=no})
    async function* native(cell){
      try{cell=await wait;yield cell;cell=yield cell+1;return cell}
      catch(error){cell=yield error;return cell+1}
      finally{observed.push(cell)}
    }
    const reference=native(4)
    const first=reference.next(0).then(r=>settled.push({id:0,...r}))
    const next=origin==='queued'?reference.throw('injected'):reference.next(8)
    const second=next.then(r=>settled.push({id:1,...r}))
    let state=startAsyncGenerator(plan,4)
    const step=(kind,fields)=>{const next=stepAsyncGenerator(plan,clone(state),event(kind,fields));state=next.state}
    step('next',{id:0,value:0});step('tick')
    if(origin==='queued'){
      step('throw',{id:1,value:'injected'})
      step('fixture-resolve',{step:0,value:5})
      resolve(5)
    }else{
      step('next',{id:1,value:8})
      step('fixture-reject',{step:0,value:'fixture'})
      reject('fixture')
    }
    while(state.jobs.length){
      step('tick')
      if(Object.hasOwn(state.frame,'error')){
        const forged=clone(state);forged.frame.error='swapped'
        assert.throws(()=>stepAsyncGenerator(plan,forged,event('tick')),/Outside/)
      }
    }
    await Promise.all([first,second])
    assert.deepEqual(state.results,settled)
    if(origin==='queued'){
      step('next',{id:2,value:8})
      while(state.jobs.length)step('tick')
      assert.deepEqual(state.results[2],{id:2,...await reference.next(8)})
    }
    assert.deepEqual(state.observations,observed)
  }
})
