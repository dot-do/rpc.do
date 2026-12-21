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

test('super initializes base fields and runs base constructor before derived fields',async()=>{
  const {lowerDerivedClass,beginDerivedClass,finishDerivedClass}=await import('./portable-class.mjs')
  const input=`export async function run(){
    class Base { base=3; constructor(delta){this.base=this.base+delta;} }
    class Derived extends Base {
      derived=this.base+7;
      constructor(delta){super(delta+2);this.derived=this.derived+5;}
    }
    const obj=new Derived(await pause('delta'));
    return [obj.base,obj.derived];
  }`
  const artifact=JSON.parse(JSON.stringify(lowerDerivedClass(input)))
  const trace=[]
  class Base { base=(trace.push('base-field'),3); constructor(delta){trace.push('base-body');this.base=this.base+delta} }
  class Derived extends Base {
    derived=(trace.push('derived-field'),this.base+7)
    constructor(delta){super(delta+2);trace.push('derived-body');this.derived=this.derived+5}
  }
  assert.deepEqual(beginDerivedClass(artifact).heap,[])
  for(const value of [-3,0,4,1000]){
    trace.length=0
    const obj=new Derived(await Promise.resolve(value))
    const actual=finishDerivedClass(artifact,{id:0,value})
    assert.deepEqual(actual.result,[obj.base,obj.derived])
    assert.deepEqual(actual.trace,trace)
  }
  assert.throws(()=>lowerDerivedClass(input.replace('super(delta+2);this.derived=this.derived+5;',
    'this.derived=this.derived+5;super(delta+2);')),/Outside/)
  assert.throws(()=>lowerDerivedClass(input.replace('derived=this.base+7','base=this.base+7')),/Outside/)
  assert.throws(()=>finishDerivedClass(artifact,{id:1,value:0}),/Outside/)
})
