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

test('logical compound accessor reads once, short circuits and preserves nullable scalar values',async()=>{
 for(const [op,value] of [['??=',false],['??=',0],['??=',null],['||=',false],['||=',7],['&&=',false],['&&=',7]]){
  const plan=lowerAccessor(source.replace('v:4','v:'+String(value)).replace('+=',op))
  const trace=[]
  const obj={v:value,get p(){trace.push('get');return this.v},set p(n){trace.push('set');this.v=n}}
  const pause=async()=>{trace.push('rhs');return false}
  if(op==='??=')obj.p??=await pause()
  if(op==='||=')obj.p||=await pause()
  if(op==='&&=')obj.p&&=await pause()
  const first=beginAccessor(plan,false)
  const actual=first.request?finishAccessor(plan,JSON.parse(JSON.stringify(first)),{id:0,value:false}):first
  assert.deepEqual({result:actual.result,trace:actual.trace},{result:obj.v,trace})
  if(!first.request)assert.throws(()=>finishAccessor(plan,first,{id:0,value:false}),/Outside/)
  if(first.request){
    const refused=finishAccessor(plan,first,{id:0,reject:42})
    assert.equal(refused.result,42)
    assert.deepEqual(refused.trace,['get','rhs'])
    assert.equal(refused.heap[0].v,value)
  }
  assert.deepEqual(beginAccessor(plan,true).trace,['get'])
 }
})

test('own Symbol.toPrimitive receives string hint before getter and downstream await',async()=>{
 const {lowerPropertyKey,beginPropertyKey,finishPropertyKey}=await import('./portable-accessor.mjs')
 const source=`export async function run(fail){
   const key={[Symbol.toPrimitive](hint){observe(hint);if(fail)throw 12;return 'p';}};
   const target={v:4,get p(){observe('get');return this.v;}};
   try{return target[key]+await pause('rhs');}catch(error){return error;}
 }`
 const plan=JSON.parse(JSON.stringify(lowerPropertyKey(source)))
 const compare=async(fail,reject)=>{
   const trace=[]
   const key={[Symbol.toPrimitive](hint){trace.push(hint);if(fail)throw 12;return 'p'}}
   const target={v:4,get p(){trace.push('get');return this.v}}
   const pause=async()=>{trace.push('rhs');if(reject)throw 9;return 5}
   let result
   try{result=target[key]+await pause()}catch(error){result=error}
   return {result,trace}
 }
 for(const [fail,reject] of [[false,false],[false,true],[true,false]]){
   const frame=beginPropertyKey(plan,fail)
   if(!fail){
     assert.deepEqual(frame.trace,['string','get','rhs'])
     assert.equal(frame.prior,4)
   }
   const actual=frame.request?finishPropertyKey(plan,frame,reject?{id:0,reject:9}:{id:0,value:5}):frame
   assert.deepEqual({result:actual.result,trace:actual.trace},await compare(fail,reject))
   assert.equal(actual.request,null)
 }
 assert.throws(()=>lowerPropertyKey(source.replace("return 'p'","return {}")),/Outside/)
 assert.throws(()=>lowerPropertyKey(source.replace('target[key]+','target[key]+=')),/Outside/)
 assert.throws(()=>finishPropertyKey(plan,{...beginPropertyKey(plan,false),prior:7},{id:0,value:5}),/Outside/)
})

test('computed compound write retains converted property reference through RHS pause',async()=>{
 const {lowerPropertyKey,beginPropertyKey,finishPropertyKey}=await import('./portable-accessor.mjs')
 const source=`export async function run(fail){
   const key={[Symbol.toPrimitive](hint){observe(hint);if(fail)throw 12;return 'p';}};
   const target={v:4,get p(){observe('get');return this.v;},set p(n){observe('set');this.v=n;}};
   try{target[key]+=await pause('rhs');return target.v;}catch(error){return error;}
 }`
 const plan=JSON.parse(JSON.stringify(lowerPropertyKey(source)))
 const compare=async(fail,reject)=>{
   const trace=[]
   const key={[Symbol.toPrimitive](hint){trace.push(hint);if(fail)throw 12;return 'p'}}
   const target={v:4,get p(){trace.push('get');return this.v},set p(n){trace.push('set');this.v=n}}
   const pause=async()=>{trace.push('rhs');if(reject)throw 9;return 5}
   let result
   try{target[key]+=await pause();result=target.v}catch(error){result=error}
   return {result,trace,heap:[{id:0,v:target.v}]}
 }
 for(const [fail,reject] of [[false,false],[false,true],[true,false]]){
   const pre=beginPropertyKey(plan,fail)
   if(pre.request)assert.deepEqual(pre.reference,{receiver:0,key:'p'})
   const actual=pre.request?finishPropertyKey(plan,JSON.parse(JSON.stringify(pre)),reject?{id:0,reject:9}:{id:0,value:5}):pre
   const {result,trace,heap}=actual
   assert.deepEqual({result,trace,heap},await compare(fail,reject))
 }
 const pre=beginPropertyKey(plan,false)
 assert.throws(()=>finishPropertyKey(plan,{...pre,reference:{receiver:0,key:'v'}},{id:0,value:5}),/Outside/)
 assert.throws(()=>finishPropertyKey(plan,{...pre,reference:{receiver:1,key:'p'}},{id:0,value:5}),/Outside/)
})

test('own data descriptors govern strict write, deletion and enumeration; inspection does not call getters',async()=>{
 const {lowerDescriptor,runDescriptor}=await import('./portable-accessor.mjs')
 const source=(w,c,e)=>`export function run(){
   const o={get q(){observe('called');return 0;}};
   Object.defineProperty(o,'p',{value:4,writable:${w},configurable:${c},enumerable:${e}});
   let write=false,drop=false;
   try{o.p=9;}catch(error){write=error instanceof TypeError;}
   const d=Object.getOwnPropertyDescriptor(o,'p'),q=Object.getOwnPropertyDescriptor(o,'q');
   const count=Object.keys(o).length;
   try{delete o.p;}catch(error){drop=error instanceof TypeError;}
   return [write,drop,count,d.value,d.writable,d.configurable,d.enumerable,typeof q.get,Object.hasOwn(o,'p')];
 }`
 function native(w,c,e){
   const trace=[]
   const o={get q(){trace.push('called');return 0}}
   Object.defineProperty(o,'p',{value:4,writable:w,configurable:c,enumerable:e})
   let write=false,drop=false
   try{o.p=9}catch(error){write=error instanceof TypeError}
   const d=Object.getOwnPropertyDescriptor(o,'p'),q=Object.getOwnPropertyDescriptor(o,'q')
   const count=Object.keys(o).length
   try{delete o.p}catch(error){drop=error instanceof TypeError}
   return {result:[write,drop,count,d.value,d.writable,d.configurable,d.enumerable,typeof q.get,Object.hasOwn(o,'p')],trace}
 }
 for(const w of [true,false])for(const c of [true,false])for(const e of [true,false]){
   const plan=JSON.parse(JSON.stringify(lowerDescriptor(source(w,c,e))))
   assert.deepEqual(runDescriptor(plan),native(w,c,e))
 }
 assert.throws(()=>lowerDescriptor(source(true,true,true).replace('typeof q.get','q.get()')),/Outside/)
 assert.throws(()=>runDescriptor({...lowerDescriptor(source(false,false,false)),writable:1}),/Outside/)
})

test('object integrity transitions distinguish existing write, new property, and deletion',async()=>{
 const {lowerIntegrity,runIntegrity}=await import('./portable-accessor.mjs')
 const source=mode=>`export function run(){
   const o={p:3};
   Object.${mode}(o);
   let write=false,add=false,drop=false;
   try{o.p=8;}catch(error){write=error instanceof TypeError;}
   try{o.q=5;}catch(error){add=error instanceof TypeError;}
   const status=[Object.isExtensible(o),Object.isSealed(o),Object.isFrozen(o)];
   const value=o.p;
   try{delete o.p;}catch(error){drop=error instanceof TypeError;}
   return [write,add,drop,status,value,Object.keys(o),Object.hasOwn(o,'q')];
 }`
 function native(mode){
   const o={p:3}
   Object[mode](o)
   let write=false,add=false,drop=false
   try{o.p=8}catch(error){write=error instanceof TypeError}
   try{o.q=5}catch(error){add=error instanceof TypeError}
   const status=[Object.isExtensible(o),Object.isSealed(o),Object.isFrozen(o)]
   const value=o.p
   try{delete o.p}catch(error){drop=error instanceof TypeError}
   return [write,add,drop,status,value,Object.keys(o),Object.hasOwn(o,'q')]
 }
 for(const mode of ['preventExtensions','seal','freeze']){
   const plan=JSON.parse(JSON.stringify(lowerIntegrity(source(mode))))
   assert.deepEqual(runIntegrity(plan),native(mode))
 }
 assert.throws(()=>lowerIntegrity(source('setPrototypeOf')),/Outside/)
 assert.throws(()=>runIntegrity({...lowerIntegrity(source('seal')),mode:'other'}),/Outside/)
})

test('explicit descriptor composes with seal and freeze in one source and transition runner',async()=>{
 const {lowerIntegrity,runIntegrity}=await import('./portable-accessor.mjs')
 const source=mode=>`export function run(){
   const o={};
   Object.defineProperty(o,'p',{value:3,writable:true,configurable:true,enumerable:false});
   Object.${mode}(o);
   let write=false,add=false,drop=false;
   try{o.p=8;}catch(error){write=error instanceof TypeError;}
   try{o.q=5;}catch(error){add=error instanceof TypeError;}
   const status=[Object.isExtensible(o),Object.isSealed(o),Object.isFrozen(o)];
   const value=o.p;
   try{delete o.p;}catch(error){drop=error instanceof TypeError;}
   return [write,add,drop,status,value,Object.keys(o),Object.hasOwn(o,'q')];
 }`
 for(const mode of ['seal','freeze']){
  const o={}
  Object.defineProperty(o,'p',{value:3,writable:true,configurable:true,enumerable:false})
  Object[mode](o)
  let write=false,add=false,drop=false
  try{o.p=8}catch(error){write=error instanceof TypeError}
  try{o.q=5}catch(error){add=error instanceof TypeError}
  const status=[Object.isExtensible(o),Object.isSealed(o),Object.isFrozen(o)]
  const value=o.p
  try{delete o.p}catch(error){drop=error instanceof TypeError}
  const compiled=lowerIntegrity(source(mode))
  assert.deepEqual(runIntegrity(JSON.parse(JSON.stringify(compiled))),
    [write,add,drop,status,value,Object.keys(o),Object.hasOwn(o,'q')])
  assert.throws(()=>runIntegrity({...compiled,enumerable:0}),/Outside/)
 }
})

test('freezing own accessors keeps setter callable but freezes ordinary data writes',async()=>{
 const {lowerFrozenAccessor,runFrozenAccessor}=await import('./portable-accessor.mjs')
 const source=`export function run(){
   let captured=2;
   const o={p:4,get q(){return captured;},set q(n){captured=n+this.p;}};
   Object.freeze(o);
   let blocked=false;
   try{o.p=5;}catch(error){blocked=error instanceof TypeError;}
   o.q=8;
   const d=Object.getOwnPropertyDescriptor(o,'q');
   return [blocked,o.p,o.q,d.configurable,typeof d.set,Object.isFrozen(o)];
 }`
 let captured=2
 const o={p:4,get q(){return captured},set q(n){captured=n+this.p}}
 Object.freeze(o)
 let blocked=false
 try{o.p=5}catch(error){blocked=error instanceof TypeError}
 o.q=8
 const d=Object.getOwnPropertyDescriptor(o,'q')
 const plan=JSON.parse(JSON.stringify(lowerFrozenAccessor(source)))
 assert.deepEqual(runFrozenAccessor(plan),[blocked,o.p,o.q,d.configurable,typeof d.set,Object.isFrozen(o)])
 assert.deepEqual(runFrozenAccessor(lowerFrozenAccessor(source.replace('o.q=8','o.q=3'))),[true,4,7,false,'function',true])
 assert.throws(()=>lowerFrozenAccessor(source.replace('captured=n+this.p','outside(n)')),/Outside/)
 assert.throws(()=>runFrozenAccessor({...plan,ordinary:Infinity}),/Outside/)
})

test('frozen computed accessor retains receiver across awaited compound write',async()=>{
 const {lowerFrozenAccessor,beginFrozenAccessor,finishFrozenAccessor}=await import('./portable-accessor.mjs')
 const source=`export async function run(fail){
   let captured=2;
   const o={p:4,get q(){return captured;},set q(n){captured=n+this.p;}};
   Object.freeze(o);
   let blocked=false;
   try{o.p=5;}catch(error){blocked=error instanceof TypeError;}
   const key={[Symbol.toPrimitive](hint){observe(hint);if(fail)throw 17;return 'q';}};
   let errorCode=0;
   try{o[key]+=await pause('rhs');}catch(error){errorCode=error;}
   const d=Object.getOwnPropertyDescriptor(o,'q');
   return [blocked,o.p,o.q,d.configurable,typeof d.set,Object.isFrozen(o),errorCode];
 }`
 const plan=JSON.parse(JSON.stringify(lowerFrozenAccessor(source)))
 async function native(fail,reject){
  const trace=[]
  let captured=2
  const o={p:4,get q(){trace.push('get');return captured},set q(n){trace.push('set');captured=n+this.p}}
  Object.freeze(o)
  let blocked=false
  try{o.p=5}catch(error){blocked=error instanceof TypeError}
  const key={[Symbol.toPrimitive](hint){trace.push(hint);if(fail)throw 17;return 'q'}}
  let errorCode=0
  try{o[key]+=await (async()=>{trace.push('rhs');if(reject)throw 9;return 8})()}catch(error){errorCode=error}
  const d=Object.getOwnPropertyDescriptor(o,'q')
  return {result:[blocked,o.p,o.q,d.configurable,typeof d.set,Object.isFrozen(o),errorCode],trace}
 }
 for(const [fail,reject] of [[false,false],[false,true],[true,false]]){
   const pre=beginFrozenAccessor(plan,fail)
   if(pre.request){
     assert.equal(pre.prior,2)
     assert.deepEqual(pre.reference,{receiver:0,key:'q'})
     assert.equal(pre.captured,2)
   }
   const end=pre.request?finishFrozenAccessor(plan,JSON.parse(JSON.stringify(pre)),reject?{id:0,reject:9}:{id:0,value:8}):pre
   const {result,trace}=end
   assert.deepEqual({result,trace},await native(fail,reject))
 }
 const pre=beginFrozenAccessor(plan,false)
 assert.throws(()=>finishFrozenAccessor(plan,{...pre,captured:6},{id:0,value:8}),/Outside/)
 assert.throws(()=>finishFrozenAccessor(plan,{...pre,reference:{receiver:1,key:'q'}},{id:0,value:8}),/Outside/)
})

test('nonconfigurable data redefinition uses SameValue and can lock but cannot unlock',async()=>{
 const {lowerRedefinition,runRedefinition}=await import('./portable-accessor.mjs')
 const source=(first,next,writable)=>`export function run(){
   const o={};
   Object.defineProperty(o,'p',{value:${first},writable:${writable},configurable:false});
   let threw=false;
   try{Object.defineProperty(o,'p',{value:${next}});}catch(error){threw=error instanceof TypeError;}
   const locked=Reflect.defineProperty(o,'p',{writable:false});
   const unlocked=Reflect.defineProperty(o,'p',{writable:true});
   const d=Object.getOwnPropertyDescriptor(o,'p');
   return [threw,locked,unlocked,Object.is(d.value,NaN),Object.is(d.value,-0),d.writable];
 }`
 for(const [first,next,a,b,writable] of [['NaN','NaN',NaN,NaN,false],['0','-0',0,-0,false],
  ['-0','0',-0,0,false],['0','-0',0,-0,true],['-0','-0',-0,-0,false]]){
  const o={}
  Object.defineProperty(o,'p',{value:a,writable,configurable:false})
  let threw=false
  try{Object.defineProperty(o,'p',{value:b})}catch(error){threw=error instanceof TypeError}
  const locked=Reflect.defineProperty(o,'p',{writable:false})
  const unlocked=Reflect.defineProperty(o,'p',{writable:true})
  const d=Object.getOwnPropertyDescriptor(o,'p')
  const artifact=JSON.parse(JSON.stringify(lowerRedefinition(source(first,next,writable))))
  assert.deepEqual(runRedefinition(artifact),[threw,locked,unlocked,Object.is(d.value,NaN),Object.is(d.value,-0),d.writable])
  assert.throws(()=>runRedefinition({...artifact,initial:NaN}),/Outside/)
 }
 assert.throws(()=>lowerRedefinition(source('undefined','-0',true)),/Outside/)
})

test('own names and Reflect keys distinguish canonical indices, strings and symbol identity',async()=>{
 const {lowerOwnKeys,runOwnKeys}=await import('./portable-accessor.mjs')
 const source=`export function run(){
   const a=Symbol('same'),b=Symbol('same'),c=Symbol.for('same'),d=Symbol.for('same');
   const o={};
   Object.defineProperty(o,'z',{value:0,enumerable:true});
   Object.defineProperty(o,a,{value:0,enumerable:true});
   Object.defineProperty(o,'10',{value:0,enumerable:true});
   Object.defineProperty(o,'01',{value:0,enumerable:true});
   Object.defineProperty(o,b,{value:0,enumerable:true});
   Object.defineProperty(o,'2',{value:0,enumerable:false});
   Object.defineProperty(o,c,{value:0,enumerable:true});
   Object.defineProperty(o,'4294967295',{value:0,enumerable:true});
   Object.defineProperty(o,'4294967294',{value:0,enumerable:true});
   return [Object.getOwnPropertyNames(o),Object.keys(o),Reflect.ownKeys(o).map(k=>k===a?'a':k===b?'b':k===c?'c':k),c===d];
 }`
 const a=Symbol('same'),b=Symbol('same'),c=Symbol.for('same'),d=Symbol.for('same')
 const o={}
 for(const [key,enumerable] of [['z',true],[a,true],['10',true],['01',true],[b,true],['2',false],[c,true],
   ['4294967295',true],['4294967294',true]])Object.defineProperty(o,key,{value:0,enumerable})
 const expected=[Object.getOwnPropertyNames(o),Object.keys(o),Reflect.ownKeys(o).map(k=>k===a?'a':k===b?'b':k===c?'c':k),c===d]
 const artifact=JSON.parse(JSON.stringify(lowerOwnKeys(source)))
 assert.deepEqual(runOwnKeys(artifact),expected)
 assert.deepEqual(runOwnKeys(lowerOwnKeys(source.replace("d=Symbol.for('same')","d=Symbol.for('other')"))).slice(0,3),expected.slice(0,3))
 assert.equal(runOwnKeys(lowerOwnKeys(source.replace("d=Symbol.for('same')","d=Symbol.for('other')")))[3],false)
 assert.throws(()=>lowerOwnKeys(source.replace("'01'","'10'")),/Outside/)
 assert.throws(()=>lowerOwnKeys(source.replace('Reflect.ownKeys','Reflect.get')),/Outside/)
})

test('inherited Set distinguishes writable shadow, locked data, and setter receiver',async()=>{
 const {lowerInheritedSet,runInheritedSet}=await import('./portable-accessor.mjs')
 const source=`export function run(){
   const proto={data:2,set via(n){this.own=n+this.data;}};
   Object.defineProperty(proto,'locked',{value:4,writable:false});
   const o=Object.create(proto);
   o.data=8;
   o.via=5;
   let blocked=false;
   try{o.locked=9;}catch(error){blocked=error instanceof TypeError;}
   return [o.own,o.data,o.locked,proto.data,proto.locked,Object.hasOwn(proto,'own'),Object.keys(o),blocked];
 }`
 const proto={data:2,set via(n){this.own=n+this.data}}
 Object.defineProperty(proto,'locked',{value:4,writable:false})
 const o=Object.create(proto)
 o.data=8
 o.via=5
 let blocked=false
 try{o.locked=9}catch(error){blocked=error instanceof TypeError}
 const artifact=JSON.parse(JSON.stringify(lowerInheritedSet(source)))
 assert.deepEqual(runInheritedSet(artifact),
   [o.own,o.data,o.locked,proto.data,proto.locked,Object.hasOwn(proto,'own'),Object.keys(o),blocked])
 assert.deepEqual(runInheritedSet(lowerInheritedSet(source.replace('o.data=8','o.data=0'))),
   [5,0,4,2,4,false,['data','own'],true])
 assert.throws(()=>lowerInheritedSet(source.replace('this.own=n+this.data','proto.own=n+this.data')),/Outside/)
 assert.throws(()=>runInheritedSet({...artifact,parent:0}),/Outside/)
})

test('two-hop lookup separates a getter receiver from its starting object',async()=>{
 const {lowerReflectGet,runReflectGet}=await import('./portable-accessor.mjs')
 const source=`export function run(){
   const base={data:2,get view(){return this.data;}};
   const mid=Object.create(base);
   mid.data=5;
   const leaf=Object.create(mid);
   const other={data:9};
   const before=[leaf.view,Reflect.get(leaf,'view',other),Reflect.get(leaf,'data',other)];
   leaf.data=7;
   return [before,leaf.view,mid.view,base.view,Object.keys(leaf),Object.keys(mid)];
 }`
 const base={data:2,get view(){return this.data}}
 const mid=Object.create(base)
 mid.data=5
 const leaf=Object.create(mid)
 const other={data:9}
 const before=[leaf.view,Reflect.get(leaf,'view',other),Reflect.get(leaf,'data',other)]
 leaf.data=7
 const artifact=JSON.parse(JSON.stringify(lowerReflectGet(source)))
 assert.deepEqual(runReflectGet(artifact),[before,leaf.view,mid.view,base.view,Object.keys(leaf),Object.keys(mid)])
 assert.deepEqual(runReflectGet(lowerReflectGet(source.replace('other={data:9}','other={data:0}')))[0],[5,0,5])
 assert.throws(()=>lowerReflectGet(source.replace("Reflect.get(leaf,'view',other)","Reflect.get(leaf,'view',base)")),/Outside/)
 assert.throws(()=>runReflectGet({...artifact,receiver:'host'}),/Outside/)
})

test('Reflect.set keeps lookup and receiver separate and reports refusal without strict throw',async()=>{
 const {lowerReflectSet,runReflectSet}=await import('./portable-accessor.mjs')
 const source=`export function run(){
   const base={data:2,set via(n){this.own=n+this.data;}};
   const leaf=Object.create(base),other={data:9};
   const setter=Reflect.set(leaf,'via',4,other);
   const shadow=Reflect.set(leaf,'data',6,other);
   const fixed=Object.create(base);
   Object.preventExtensions(fixed);
   const noAdd=Reflect.set(leaf,'data',7,fixed);
   let threw=false;
   try{fixed.data=7;}catch(error){threw=error instanceof TypeError;}
   const locked={};
   Object.defineProperty(locked,'data',{value:11,writable:false});
   const noWrite=Reflect.set(leaf,'data',8,locked);
   return [setter,shadow,noAdd,threw,noWrite,other.own,other.data,base.data,
     Object.hasOwn(leaf,'own'),Object.hasOwn(fixed,'data'),locked.data];
 }`
 const base={data:2,set via(n){this.own=n+this.data}}
 const leaf=Object.create(base),other={data:9}
 const setter=Reflect.set(leaf,'via',4,other)
 const shadow=Reflect.set(leaf,'data',6,other)
 const fixed=Object.create(base)
 Object.preventExtensions(fixed)
 const noAdd=Reflect.set(leaf,'data',7,fixed)
 let threw=false
 try{fixed.data=7}catch(error){threw=error instanceof TypeError}
 const locked={}
 Object.defineProperty(locked,'data',{value:11,writable:false})
 const noWrite=Reflect.set(leaf,'data',8,locked)
 const artifact=JSON.parse(JSON.stringify(lowerReflectSet(source)))
 assert.deepEqual(runReflectSet(artifact),[setter,shadow,noAdd,threw,noWrite,other.own,other.data,base.data,
   Object.hasOwn(leaf,'own'),Object.hasOwn(fixed,'data'),locked.data])
 assert.throws(()=>lowerReflectSet(source.replace("'via',4,other","'via',4,leaf")),/Outside/)
 assert.throws(()=>runReflectSet({...artifact,receiver:null}),/Outside/)
})

test('prototype replacement affects lookup, refuses cycle and preserves frozen link',async()=>{
 const {lowerPrototypeChange,runPrototypeChange}=await import('./portable-accessor.mjs')
 const source=`export function run(){
   const base={p:2},alt={p:4},leaf=Object.create(base);
   const before=leaf.p;
   const changed=Reflect.setPrototypeOf(leaf,alt);
   const inherited=leaf.p;
   leaf.p=8;
   let cycle=false;
   try{Object.setPrototypeOf(alt,leaf);}catch(error){cycle=error instanceof TypeError;}
   Object.preventExtensions(leaf);
   const same=Object.setPrototypeOf(leaf,alt)===leaf;
   const refused=Reflect.setPrototypeOf(leaf,base);
   return [before,changed,inherited,leaf.p,base.p,alt.p,cycle,same,refused,Object.getPrototypeOf(leaf)===alt];
 }`
 const base={p:2},alt={p:4},leaf=Object.create(base)
 const before=leaf.p
 const changed=Reflect.setPrototypeOf(leaf,alt)
 const inherited=leaf.p
 leaf.p=8
 let cycle=false
 try{Object.setPrototypeOf(alt,leaf)}catch(error){cycle=error instanceof TypeError}
 Object.preventExtensions(leaf)
 const same=Object.setPrototypeOf(leaf,alt)===leaf
 const refused=Reflect.setPrototypeOf(leaf,base)
 const artifact=JSON.parse(JSON.stringify(lowerPrototypeChange(source)))
 assert.deepEqual(runPrototypeChange(artifact),
   [before,changed,inherited,leaf.p,base.p,alt.p,cycle,same,refused,Object.getPrototypeOf(leaf)===alt])
 assert.throws(()=>lowerPrototypeChange(source.replace('leaf,alt','leaf,Object.prototype')),/Outside/)
 assert.throws(()=>runPrototypeChange({...artifact,newPrototype:0}),/Outside/)
})

test('object spread copies enumerable own keys, invokes source getter once, and replaces target setter',async()=>{
 const {lowerObjectSpread,runObjectSpread}=await import('./portable-accessor.mjs')
 const input=`export function run(){
   const source={z:3,'10':4,get x(){observe('get');return 7;},'2':5};
   Object.defineProperty(source,'hidden',{value:9});
   const target={set x(n){observe('set');}, first:1,...source,z:8};
   const d=Object.getOwnPropertyDescriptor(target,'x');
   return [Object.keys(target),target.z,d.value,d.writable,d.enumerable,d.configurable,Object.hasOwn(target,'hidden')];
 }`
 const trace=[]
 const source={z:3,'10':4,get x(){trace.push('get');return 7},'2':5}
 Object.defineProperty(source,'hidden',{value:9})
 const target={set x(n){trace.push('set')},first:1,...source,z:8}
 const d=Object.getOwnPropertyDescriptor(target,'x')
 const plan=JSON.parse(JSON.stringify(lowerObjectSpread(input)))
 assert.deepEqual(runObjectSpread(plan),{trace,result:[Object.keys(target),target.z,d.value,d.writable,
   d.enumerable,d.configurable,Object.hasOwn(target,'hidden')]})
 assert.throws(()=>lowerObjectSpread(input.replace('...source','...foreign')),/Outside/)
 assert.throws(()=>runObjectSpread({...plan,hidden:()=>1}),/Outside/)
})

test('spread copies enumerable local and registered Symbol keys without merging descriptions',async()=>{
 const {lowerSymbolSpread,runSymbolSpread}=await import('./portable-accessor.mjs')
 const input=`export function run(){
   const local=Symbol('same'),other=Symbol('same'),reg=Symbol.for('shared'),alias=Symbol.for('shared'),hidden=Symbol('same');
   const source={};
   Object.defineProperty(source,local,{value:2,enumerable:true});
   Object.defineProperty(source,reg,{value:3,enumerable:true});
   Object.defineProperty(source,other,{value:4,enumerable:true});
   Object.defineProperty(source,hidden,{value:5});
   const copy={...source};
   const d=Object.getOwnPropertyDescriptor(copy,local);
   return [copy[local],copy[other],copy[alias],Object.hasOwn(copy,hidden),Object.keys(copy).length,
     Reflect.ownKeys(copy).map(k=>k===local?'local':k===reg?'reg':k===other?'other':'unknown'),
     d.writable,d.enumerable,d.configurable];
 }`
 const local=Symbol('same'),other=Symbol('same'),reg=Symbol.for('shared'),alias=Symbol.for('shared'),hidden=Symbol('same')
 const source={}
 Object.defineProperty(source,local,{value:2,enumerable:true})
 Object.defineProperty(source,reg,{value:3,enumerable:true})
 Object.defineProperty(source,other,{value:4,enumerable:true})
 Object.defineProperty(source,hidden,{value:5})
 const copy={...source}
 const d=Object.getOwnPropertyDescriptor(copy,local)
 const expected=[copy[local],copy[other],copy[alias],Object.hasOwn(copy,hidden),Object.keys(copy).length,
   Reflect.ownKeys(copy).map(k=>k===local?'local':k===reg?'reg':k===other?'other':'unknown'),
   d.writable,d.enumerable,d.configurable]
 const plan=JSON.parse(JSON.stringify(lowerSymbolSpread(input)))
 assert.deepEqual(runSymbolSpread(plan),expected)
 assert.deepEqual(runSymbolSpread(lowerSymbolSpread(input.replace("alias=Symbol.for('shared')","alias=Symbol.for('other')")))[2],
   {kind:'undefined'})
 assert.throws(()=>lowerSymbolSpread(input.replace('...source','...foreign')),/Outside/)
 assert.throws(()=>runSymbolSpread({...plan,symbols:['a','b',{},'c','d']}),/Outside/)
})

test('object binding and assignment distinguish nullish source, missing property, and own null',async()=>{
 const {lowerDestructureSource,runDestructureSource}=await import('./portable-accessor.mjs')
 const input=`export function run(mode){
   const source=mode===0?null:mode===1?undefined:mode===2?{}:mode===3?{p:null}:{p:0};
   let a=9,inner;
   try{
     {let {p:a=(observe('declare'),10)}=source;inner=a;}
     ({p:a=(observe('assign'),11)}=source);
     return [inner,a,false];
   }catch(error){return [inner,a,error instanceof TypeError];}
 }`
 function native(mode){
   const trace=[]
   const source=mode===0?null:mode===1?undefined:mode===2?{}:mode===3?{p:null}:{p:0}
   let a=9,inner
   const result=(()=>{
     try{
       {let {p:a=(trace.push('declare'),10)}=source;inner=a}
       ;({p:a=(trace.push('assign'),11)}=source)
       return [inner,a,false]
     }catch(error){return [inner,a,error instanceof TypeError]}
   })()
   return {trace,result:result.map(v=>v===undefined?{kind:'undefined'}:v)}
 }
 const plan=JSON.parse(JSON.stringify(lowerDestructureSource(input)))
 for(const mode of [0,1,2,3,4])assert.deepEqual(runDestructureSource(plan,mode),native(mode))
 assert.throws(()=>runDestructureSource(plan,{}),/Outside/)
 assert.throws(()=>lowerDestructureSource(input.replace("observe('declare')","outside('declare')")),/Outside/)
 assert.throws(()=>lowerDestructureSource(input.replace('let {p:a=', 'const {p:a=')),/Outside/)
})

test('Object.fromEntries consumes bounded pairs, updates duplicate in place, and creates only own data',async()=>{
 const {lowerFromEntries,runFromEntries}=await import('./portable-accessor.mjs')
 const source=`export function run(){
   const local=Symbol('key');
   const pairs=[['z',1],[local,2],['a',3],[2,4],['__proto__',5],['z',6]];
   const o=Object.fromEntries(pairs);
   const d=Object.getOwnPropertyDescriptor(o,local);
   return [Object.keys(o),Reflect.ownKeys(o).map(k=>k===local?'local':k),o.z,o[local],
     Object.hasOwn(o,'__proto__'),o['__proto__'],d.writable,d.enumerable,d.configurable,Object.getPrototypeOf(o)===Object.prototype];
 }`
 const local=Symbol('key'),pairs=[['z',1],[local,2],['a',3],[2,4],['__proto__',5],['z',6]]
 const o=Object.fromEntries(pairs),d=Object.getOwnPropertyDescriptor(o,local)
 const artifact=JSON.parse(JSON.stringify(lowerFromEntries(source)))
 assert.deepEqual(runFromEntries(artifact),[Object.keys(o),Reflect.ownKeys(o).map(k=>k===local?'local':k),o.z,o[local],
   Object.hasOwn(o,'__proto__'),o['__proto__'],d.writable,d.enumerable,d.configurable,Object.getPrototypeOf(o)===Object.prototype])
 assert.deepEqual(runFromEntries(lowerFromEntries(source.replace("['z',6]","[local,6]"))).slice(2,4),[1,6])
 assert.throws(()=>lowerFromEntries(source.replace('Object.fromEntries(pairs)','Object.fromEntries(injected)')),/Outside/)
 assert.throws(()=>lowerFromEntries(source.replace("['z',1]","[{},1]")),/Outside/)
 const forged=structuredClone(artifact);forged.entries[0]=['foreign',0,3]
 assert.throws(()=>runFromEntries(forged),/Outside/)
})

test('Object.entries and values snapshot own strings but read later descriptors live',async()=>{
 const {lowerObjectEnumeration,runObjectEnumeration}=await import('./portable-accessor.mjs')
 const source=`export function run(pairs){
   const local=Symbol('local');
   const o={z:1,get gate(){observe('get');delete this.later;this.added=9;return 7;},later:3,'2':4,[local]:8};
   Object.defineProperty(o,'hidden',{value:6});
   const projected=pairs?Object.entries(o):Object.values(o);
   return [projected,Object.keys(o),Object.hasOwn(o,'later'),Object.hasOwn(o,'added')];
 }`
 function native(pairs){
  const trace=[]
  const local=Symbol('local')
  const o={z:1,get gate(){trace.push('get');delete this.later;this.added=9;return 7},later:3,'2':4,[local]:8}
  Object.defineProperty(o,'hidden',{value:6})
  const projected=pairs?Object.entries(o):Object.values(o)
  return {trace,result:[projected,Object.keys(o),Object.hasOwn(o,'later'),Object.hasOwn(o,'added')]}
 }
 const artifact=JSON.parse(JSON.stringify(lowerObjectEnumeration(source)))
 for(const pairs of [true,false])assert.deepEqual(runObjectEnumeration(artifact,pairs),native(pairs))
 assert.throws(()=>lowerObjectEnumeration(source.replace('delete this.later','delete foreign.later')),/Outside/)
 assert.throws(()=>runObjectEnumeration(artifact,0),/Outside/)
})

test('ordinary ToPrimitive fallback uses hint order and rejects two nonprimitive results',async()=>{
 const {lowerOrdinaryCoercion,runOrdinaryCoercion}=await import('./portable-accessor.mjs')
 const source=`export function run(stringHint,valueUseful,textUseful){
   const o={n:4,valueOf(){observe('valueOf');return valueUseful?this.n:{};},
     toString(){observe('toString');return textUseful?'12':{};}};
   try{return stringHint?String(o):Number(o);}catch(error){return error instanceof TypeError;}
 }`
 function native(stringHint,valueUseful,textUseful){
  const trace=[]
  const o={n:4,valueOf(){trace.push('valueOf');return valueUseful?this.n:{}},
    toString(){trace.push('toString');return textUseful?'12':{}}}
  let result
  try{result=stringHint?String(o):Number(o)}catch(error){result=error instanceof TypeError}
  return {trace,result}
 }
 const plan=JSON.parse(JSON.stringify(lowerOrdinaryCoercion(source)))
 for(const stringHint of [true,false])for(const valueUseful of [true,false])for(const textUseful of [true,false])
  assert.deepEqual(runOrdinaryCoercion(plan,stringHint,valueUseful,textUseful),native(stringHint,valueUseful,textUseful))
 assert.throws(()=>lowerOrdinaryCoercion(source.replace('this.n','ambient.n')),/Outside/)
 assert.throws(()=>runOrdinaryCoercion(plan,'string',true,true),/Outside/)
})
