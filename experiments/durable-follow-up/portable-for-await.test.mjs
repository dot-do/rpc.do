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
