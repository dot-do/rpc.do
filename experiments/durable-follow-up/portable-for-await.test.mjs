import {test} from 'bun:test'
import assert from 'node:assert/strict'
import {lowerForAwait, replayForAwait} from './portable-for-await.mjs'

const source=`export async function run(){
 let sum=0;
 for await (const item of fixture()) {
   const reply=await pause(item);
   if(reply===0)break;
   sum=sum+reply;
 }
 return sum;
}`

async function native(values) {
  const trace=[]
  let index=0
  const fixture=()=>({
    [Symbol.asyncIterator](){return this},
    async next(){trace.push('next');return index<2?{done:false,value:++index}:{done:true}},
    async return(){trace.push('close');return {done:true}},
  })
  const pause=async item=>{trace.push(['body',item]);return values[item-1]}
  let sum=0
  for await (const item of fixture()){
    const reply=await pause(item)
    if(reply===0)break
    sum=sum+reply
  }
  return {sum,trace}
}

test('actual bounded for-await lowering, native serial acquisition and awaited early close',async()=>{
  const plan=lowerForAwait(source)
  for(const values of [[0],[5,0],[5,8]]){
    const journal=[]
    let state=replayForAwait(plan,journal)
    while(state.request){
      const {id,kind,item}=state.request
      journal.push({id,value:kind==='body'?values[item-1]:null})
      state=replayForAwait(plan,journal)
      if(kind==='body'&&values[item-1]===0){
        assert.equal(state.request.kind,'close')
        assert.equal(state.result,null)
        assert.throws(()=>replayForAwait(plan,[...journal,{id,value:null}]))
      }
    }
    assert.deepEqual({sum:state.result,trace:state.trace},await native(values))
    assert.throws(()=>replayForAwait(plan,[...journal,{id:journal.length,value:null}]))
  }
  assert.throws(()=>lowerForAwait(source.replace('await pause','pause')))
  assert.throws(()=>lowerForAwait(source.replace('fixture()','other()')))
  assert.throws(()=>replayForAwait(plan,[{id:0,value:1}]))
  assert.throws(()=>replayForAwait(plan,[{id:0,value:null},{id:1,value:null}]))
  assert.deepEqual(replayForAwait(JSON.parse(JSON.stringify(plan)),[]),replayForAwait(plan,[]))
})

test('async close rejects break, original body throw wins, rejected next does not close',async()=>{
  const cases=[
    {replies:[null,0,'close error'], trace:['next',['body',1],'close'], error:'close error'},
    {replies:[null,'body error','close error'], trace:['next',['body',1],'close'], error:'body error'},
    {replies:['next error'],trace:['next'],error:'next error'},
  ]
  for(const {replies,trace,error} of cases){
    const observed=[]
    let cursor=0
    const read=()=>{const v=replies[cursor++];if(typeof v==='string')throw v;return v}
    const fixture=()=>({
      [Symbol.asyncIterator](){return this},
      async next(){observed.push('next');read();return {value:1,done:false}},
      async return(){observed.push('close');read();return {done:true}},
    })
    const pause=async item=>{observed.push(['body',item]);return read()}
    let nativeError
    try {
      for await(const item of fixture()) if(await pause(item)===0)break
    } catch(e){nativeError=e}
    assert.equal(nativeError,error)
    assert.deepEqual(observed,trace)
    const plan=lowerForAwait(source)
    const journal=replies.map((value,id)=>typeof value==='string'?{id,reject:value}:{id,value})
    const state=replayForAwait(plan,journal)
    assert.deepEqual(state,{request:null,result:null,error,trace})
    if(journal.length===3){
      const waiting=replayForAwait(plan,journal.slice(0,2))
      assert.equal(waiting.request.kind,'close')
      assert.equal(waiting.result,null)
      assert.equal(waiting.error,undefined)
    }
  }
})
