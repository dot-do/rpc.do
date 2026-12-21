import {test} from 'bun:test'
import assert from 'node:assert/strict'
import {lowerClass, beginClass, finishClass} from './portable-class.mjs'

const source=`export async function run(){
 class Counter {
  value=3;
  constructor(delta){this.value=this.value+delta;}
  read(){return this.value;}
 }
 const a=new Counter(await pause('delta'));
 const b=new Counter(8);
 return [a.read(),b.read(),a===b];
}`

test('paused argument precedes own initialization, constructor and receiver-bound reads',async()=>{
  const plan=JSON.parse(JSON.stringify(lowerClass(source)))
  assert.deepEqual(beginClass(plan),{format:'portable-class-frame/1',plan,request:{id:0,label:'delta'},heap:[]})
  for(const delta of [4,8]){
    let calls=0
    const native=(async()=>{
      class Counter {
        value=3
        constructor(delta){this.value=this.value+delta}
        read(){return this.value}
      }
      const a=new Counter(await (async()=>{calls++;return delta})())
      const b=new Counter(8)
      return [a.read(),b.read(),a===b]
    })()
    const result=finishClass(plan,{id:0,value:delta})
    assert.deepEqual(result.result,await native)
    assert.equal(calls,1)
    assert.deepEqual(result.heap,[{id:0,fields:{value:3+delta}},{id:1,fields:{value:11}}])
  }
  assert.throws(()=>finishClass(plan,{id:1,value:4}))
  assert.throws(()=>finishClass(plan,{id:0,get value(){throw Error('must not run')}}),/Outside/)
  for(const invalid of [source.replace('value=3','static value=3'),source.replace('class Counter','class Counter extends Other'),
    source.replace('this.value=this.value+delta','this.value=delta+this.value'),source.replace('a.read()','b.read()')]){
    assert.throws(()=>lowerClass(invalid),/Outside/)
  }
})
