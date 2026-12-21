import {test} from 'bun:test'
import assert from 'node:assert/strict'
import {lowerAccessor,beginAccessor,finishAccessor} from './portable-accessor.mjs'

const source=`export async function run(fail){
  const target={
    v:4,
    get p(){if(fail)throw 12;return this.v;},
    set p(n){this.v=n;}
  };
  try {target.p+=await pause('rhs');return target.v;} catch(error){return error;}
}`

test('own getter precedes await, pinned reference writes only after successful RHS, getter failure skips RHS',async()=>{
 async function native(fail,reject){
  const trace=[]
  const target={v:4,get p(){trace.push('get');if(fail)throw 12;return this.v},set p(n){trace.push('set');this.v=n}}
  const pause=async()=>{trace.push('rhs');if(reject)throw 42;return 5}
  let result
  try {target.p+=await pause();result=target.v}catch(error){result=error}
  return {result,trace,heap:[{id:0,v:target.v}]}
 }
 const plan=JSON.parse(JSON.stringify(lowerAccessor(source)))
 const paused=beginAccessor(plan,false)
 assert.deepEqual(paused.trace,['get','rhs'])
 assert.deepEqual(paused.heap,[{id:0,v:4}])
 assert.deepEqual(paused.request,{id:0,label:'rhs'})
 const ok=finishAccessor(plan,JSON.parse(JSON.stringify(paused)),{id:0,value:5})
 const rejected=finishAccessor(plan,paused,{id:0,reject:42})
 const skipped=beginAccessor(plan,true)
 for(const [actual,fail,reject] of [[ok,false,false],[rejected,false,true],[skipped,true,false]]){
  const {result,trace,heap}=actual
  assert.deepEqual({result,trace,heap},await native(fail,reject))
  assert.equal(actual.request,null)
 }
 for(const bad of [{...paused,prior:8},{...paused,heap:[{id:1,v:4}]},skipped]){
  assert.throws(()=>finishAccessor(plan,bad,{id:0,value:5}),/Outside/)
 }
 assert.throws(()=>finishAccessor(plan,paused,{id:1,value:5}),/Outside/)
 let read=false
 assert.throws(()=>finishAccessor(plan,{...paused,get prior(){read=true;return 4}},{id:0,value:5}),/Outside/)
 assert.equal(read,false)
 assert.throws(()=>lowerAccessor(source.replace('return this.v','return outside()')),/Outside/)
})
