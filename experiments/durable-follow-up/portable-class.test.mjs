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

test('private field same spelling on different classes has separate brand',async()=>{
  const {lowerPrivateClass,runPrivateClass}=await import('./portable-class.mjs')
  const source=`export function run() {
    class A { #x=4; static read(o){return o.#x;} }
    class B { #x=4; static read(o){return o.#x;} }
    const a=new A(), b=new B();
    const out=[A.read(a),B.read(b)];
    try { A.read(b); } catch(error) { out.push(error instanceof TypeError); }
    return out;
  }`
  class A { #x=4; static read(o){return o.#x} }
  class B { #x=4; static read(o){return o.#x} }
  const a=new A(), b=new B()
  const expected=[A.read(a),B.read(b)]
  try { A.read(b) } catch(error) { expected.push(error instanceof TypeError) }
  const artifact=JSON.parse(JSON.stringify(lowerPrivateClass(source)))
  const actual=runPrivateClass(artifact)
  assert.deepEqual(actual.result,expected)
  assert.deepEqual(actual.heap.map(x=>[x.id,x.brand,x.value]),[[0,0,4],[1,1,4]])
  assert.deepEqual(runPrivateClass(lowerPrivateClass(source.replace('#x=4; static read(o){return o.#x;} }\n    class B { #x=4','#x=9; static read(o){return o.#x;} }\n    class B { #x=7'))).result,[9,7,true])
  assert.throws(()=>lowerPrivateClass(source.replace('A.read(b);','A.read(a);')),/Outside/)
  assert.throws(()=>runPrivateClass({...artifact,brands:[0,0]}),/Outside/)
})

test('overridden method uses base super lookup but keeps the derived receiver',async()=>{
  const {lowerDerivedClass,beginDerivedClass,finishDerivedClass}=await import('./portable-class.mjs')
  const source=`export async function run(){
    class Base {
      base=3;
      constructor(delta){this.base=this.base+delta;}
      read(){return this.base;}
    }
    class Derived extends Base {
      derived=this.base+7;
      constructor(delta){super(delta+2);this.derived=this.derived+5;}
      read(){return super.read()+this.derived;}
    }
    const obj=new Derived(await pause('delta'));
    return [obj.base,obj.read()];
  }`
  const trace=[]
  class Base { base=3; constructor(delta){this.base=this.base+delta} read(){trace.push('base-method');return this.base} }
  class Derived extends Base {
    derived=this.base+7
    constructor(delta){super(delta+2);this.derived=this.derived+5}
    read(){trace.push('derived-method');return super.read()+this.derived}
  }
  const plan=JSON.parse(JSON.stringify(lowerDerivedClass(source)))
  assert.deepEqual(beginDerivedClass(plan).heap,[])
  for(const value of [0,6]){
    trace.length=0
    const obj=new Derived(await Promise.resolve(value))
    const actual=finishDerivedClass(plan,{id:0,value})
    assert.deepEqual(actual.result,[obj.base,obj.read()])
    assert.deepEqual(actual.trace.slice(-2),trace)
    assert.deepEqual(actual.heap,[{id:0,fields:{base:obj.base,derived:obj.derived}}])
  }
  for(const bad of [source.replace('super.read()','this.read()'),source.replace('super.read()','super.other()'),
    source.replace('obj.read()','(0,obj.read)()')])assert.throws(()=>lowerDerivedClass(bad),/Outside/)
  assert.throws(()=>finishDerivedClass(plan,{id:0,value:'6'}),/Outside/)
})

test('base and derived brands coexist on one receiver without sharing private slots',async()=>{
  const {lowerPrivateInheritance,runPrivateInheritance}=await import('./portable-class.mjs')
  const source=`export function run() {
    class A { #x=3; constructor(n){this.#x=this.#x+n;} read(){return this.#x;} }
    class B extends A { #x=7; constructor(n){super(n+2);this.#x=this.#x+n;} read(){return [super.read(),this.#x];} }
    const o=new B(4);
    return o.read();
  }`
  const trace=[]
  class A {
    #x=(trace.push(['initialize',0]),3)
    constructor(n){this.#x=this.#x+n;trace.push(['write',0,this.#x])}
    read(){trace.push(['read',0]);return this.#x}
  }
  class B extends A {
    #x=(trace.push(['initialize',1]),7)
    constructor(n){super(n+2);this.#x=this.#x+n;trace.push(['write',1,this.#x])}
    read(){const base=super.read();trace.push(['read',1]);return [base,this.#x]}
  }
  const actual=runPrivateInheritance(JSON.parse(JSON.stringify(lowerPrivateInheritance(source))))
  assert.deepEqual(actual.result,new B(4).read())
  assert.deepEqual(actual.trace,trace)
  assert.deepEqual(actual.heap,[{id:0,slots:[{brand:0,value:9},{brand:1,value:11}]}])
  assert.deepEqual(runPrivateInheritance(lowerPrivateInheritance(source.replace('new B(4)','new B(0)'))).result,new B(0).read())
  assert.throws(()=>lowerPrivateInheritance(source.replace('super.read()','this.read()')),/Outside/)
  assert.throws(()=>runPrivateInheritance({...lowerPrivateInheritance(source),brands:[0,0]}),/Outside/)
})

test('static fields and block run once at class definition, throwing before any instantiation',async()=>{
  const {lowerStaticClass,runStaticClass}=await import('./portable-class.mjs')
  const source=`export function run(fail){
    try {
      class A {
        static first=observe(3);
        static { if(fail)throw 17; observe(this.first+2); }
        static second=observe(this.first+4);
        own=observe(7);
        constructor(){observe(this.own+8);}
      }
      const a=new A(),b=new A();
      return a===b;
    } catch(error){return error;}
  }`
  function native(fail){
    const trace=[]
    const observe=n=>{trace.push(n);return n}
    try {
      class A {
        static first=observe(3)
        static { if(fail)throw 17; observe(this.first+2) }
        static second=observe(this.first+4)
        own=observe(7)
        constructor(){observe(this.own+8)}
      }
      const a=new A(),b=new A()
      return {result:a===b,trace}
    } catch(error){return {result:error,trace}}
  }
  const plan=JSON.parse(JSON.stringify(lowerStaticClass(source)))
  for(const fail of [false,true]){
    const {result,trace,heap,classState}=runStaticClass(plan,fail)
    assert.deepEqual({result,trace},native(fail))
    assert.deepEqual(heap,fail?[]:[{id:0,own:7},{id:1,own:7}])
    assert.deepEqual(classState,fail?null:{first:3,second:7})
  }
  assert.throws(()=>lowerStaticClass(source.replace('observe(this.first+2)','external(this.first+2)')),/Outside/)
  assert.throws(()=>runStaticClass(plan,0),/Outside/)
})
