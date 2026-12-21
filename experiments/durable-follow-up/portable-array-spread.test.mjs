import {test} from 'bun:test'
import assert from 'node:assert/strict'
import {lowerArraySpread,runArraySpread} from './portable-array-spread.mjs'
const input=`export function run(){
 const child={n:3};
 const source=[,null,child],alias=source;
 alias.push(child);
 const copy=[...source];
 child.n=7;
 source[1]=8;
 return [0 in source,0 in copy,copy[0]===undefined,copy[1]===null,source.length,copy.length,
   copy[2]===copy[3],copy[2]===child,copy[2].n,source===copy,source[1],copy[1]];
}`
test('array iterator spread densifies holes and copies shallow aliases',()=>{
 const child={n:3}
 const source=[,null,child],alias=source
 alias.push(child)
 const copy=[...source]
 child.n=7;source[1]=8
 const plan=JSON.parse(JSON.stringify(lowerArraySpread(input)))
 assert.deepEqual(runArraySpread(plan),[0 in source,0 in copy,copy[0]===undefined,copy[1]===null,source.length,copy.length,
   copy[2]===copy[3],copy[2]===child,copy[2].n,source===copy,source[1],copy[1]])
 assert.throws(()=>lowerArraySpread(input.replace('alias.push(child)','alias.push(foreign)')),/Outside/)
 assert.throws(()=>lowerArraySpread(input.replace('[,null,child]','[0,null,child]')),/Outside/)
 assert.throws(()=>runArraySpread({...plan,initial:'object'}),/Outside/)
})

test('built-in Array.values reads current length and holes, with sticky done after growth',async()=>{
 const {lowerLiveArrayIterator,beginLiveArrayIterator,finishLiveArrayIterator}=await import('./portable-array-spread.mjs')
 const source=`export async function run(){
   const source=[4,,6],alias=source;
   const it=source.values();
   const first=it.next().value;
   const length=await pause('length');
   alias.length=length;
   alias.push(9);
   const a=it.next(),b=it.next(),c=it.next();
   alias.push(8);
   const later=it.next();
   return [first,a.value,a.done,b.value,b.done,c.value,c.done,later.value,later.done];
 }`
 const plan=JSON.parse(JSON.stringify(lowerLiveArrayIterator(source)))
 const frame=beginLiveArrayIterator(plan)
 assert.deepEqual(frame.request,{id:0,label:'length'})
 assert.equal(frame.index,1)
 for(const value of [0,1,2,3,4]){
  const source=[4,,6],alias=source,it=source.values(),first=it.next().value
  alias.length=await Promise.resolve(value)
  alias.push(9)
  const a=it.next(),b=it.next(),c=it.next()
  alias.push(8)
  const later=it.next()
  const expected=[first,a.value,a.done,b.value,b.done,c.value,c.done,later.value,later.done]
    .map(v=>v===undefined?{kind:'undefined'}:v)
  assert.deepEqual(finishLiveArrayIterator(plan,JSON.parse(JSON.stringify(frame)),{id:0,value}),expected)
 }
 assert.throws(()=>finishLiveArrayIterator(plan,{...frame,index:0},{id:0,value:4}),/Outside/)
 assert.throws(()=>finishLiveArrayIterator(plan,frame,{id:0,value:5}),/Outside/)
 assert.throws(()=>lowerLiveArrayIterator(source.replace('source.values()','source.keys()')),/Outside/)
})

test('argument spread drains between awaited leading mutation and trailing push',async()=>{
 const {lowerArgumentSpread,beginArgumentSpread,finishArgumentSpread}=await import('./portable-array-spread.mjs')
 const input=`export async function run(){
   const collect=(...args)=>args;
   const source=[,null,6],alias=source;
   const result=collect((alias[2]=await pause('lead')),...source,(alias.push(8),9));
   return [result.length,result[0],1 in result,result[1]===undefined,result[2]===null,
     result[3],result[4],source.length,source[3]];
 }`
 const plan=JSON.parse(JSON.stringify(lowerArgumentSpread(input)))
 const frame=beginArgumentSpread(plan)
 assert.deepEqual(frame.request,{id:0,label:'lead'})
 assert.equal(frame.initialThird,6)
 for(const value of [0,15]){
  const collect=(...args)=>args
  const source=[,null,6],alias=source
  const result=collect((alias[2]=await Promise.resolve(value)),...source,(alias.push(8),9))
  assert.deepEqual(finishArgumentSpread(plan,JSON.parse(JSON.stringify(frame)),{id:0,value}),
   [result.length,result[0],1 in result,result[1]===undefined,result[2]===null,
    result[3],result[4],source.length,source[3]])
 }
 assert.throws(()=>finishArgumentSpread(plan,{...frame,initialThird:15},{id:0,value:15}),/Outside/)
 assert.throws(()=>finishArgumentSpread(plan,frame,{id:1,value:0}),/Outside/)
 assert.throws(()=>lowerArgumentSpread(input.replace('...source','...foreign')),/Outside/)
})

test('sparse spread drives ordered defaults and dense rest without mapping strict arguments',async()=>{
 const {lowerDefaultsFromSpread,runDefaultsFromSpread}=await import('./portable-array-spread.mjs')
 const input=`export function run(){
   function collect(a=2,b=a+3,...tail){
     const prior=arguments[0];
     a=8;
     return [prior,arguments[0],b,tail.length,0 in tail,tail[0]===undefined,tail[1]===null,arguments.length,0 in arguments,a];
   }
   const sparse=[,,,null],nulls=[null,null,,null];
   return [collect(...sparse),collect(...nulls),collect()];
 }`
 function collect(a=2,b=a+3,...tail){
  const prior=arguments[0]
  a=8
  return [prior,arguments[0],b,tail.length,0 in tail,tail[0]===undefined,tail[1]===null,arguments.length,0 in arguments,a]
 }
 const sparse=[,,,null],nulls=[null,null,,null]
 const expected=[collect(...sparse),collect(...nulls),collect()].map(row=>row.map(v=>v===undefined?{kind:'undefined'}:v))
 const plan=JSON.parse(JSON.stringify(lowerDefaultsFromSpread(input)))
 assert.deepEqual(runDefaultsFromSpread(plan),expected)
 assert.throws(()=>lowerDefaultsFromSpread(input.replace('b=a+3','b=b+3')),/Outside/)
 assert.throws(()=>lowerDefaultsFromSpread(input.replace('const prior=arguments[0]','const prior=arguments.callee')),/Outside/)
 assert.throws(()=>runDefaultsFromSpread({...plan,first:null}),/Outside/)
})

test('lexical destructuring defaults see earlier bindings but not a shadowed later binding',async()=>{
 const {lowerBindingDefaults,runBindingDefaults}=await import('./portable-array-spread.mjs')
 const input=`export function run(forward){
   let b=90;
   try{
     if(forward){
       let [a=(observe('a'),b),b=(observe('b'),2)]=[,];
       return [a,b];
     }
     let [a=(observe('a'),1),b=(observe('b'),a+2)]=[,];
     return [a,b];
   }catch(error){return [error instanceof ReferenceError,b];}
 }`
 function native(forward){
  const trace=[]
  let b=90
  const result=(()=>{
    try{
      if(forward){
        let [a=(trace.push('a'),b),b=(trace.push('b'),2)]=[,]
        return [a,b]
      }
      let [a=(trace.push('a'),1),b=(trace.push('b'),a+2)]=[,]
      return [a,b]
    }catch(error){return [error instanceof ReferenceError,b]}
  })()
  return {result,trace}
 }
 const plan=JSON.parse(JSON.stringify(lowerBindingDefaults(input)))
 for(const forward of [false,true])assert.deepEqual(runBindingDefaults(plan,forward),native(forward))
 assert.deepEqual(runBindingDefaults(lowerBindingDefaults(input.replace('b=90','b=4')),true),{result:[true,4],trace:['a']})
 assert.throws(()=>lowerBindingDefaults(input.replace("observe('a')","outside('a')")),/Outside/)
 assert.throws(()=>runBindingDefaults(plan,1),/Outside/)
})

test('independent earlier-default lexical pattern admits pure and observed source without a forward branch',async()=>{
 const {lowerBindingDefaults,runBindingDefaults}=await import('./portable-array-spread.mjs')
 const source=`export function run(){
  let [a=3,b=a+4]=[,];
  return [a,b];
 }`
 const [a=3,b=a+4]=[,]
 const artifact=JSON.parse(JSON.stringify(lowerBindingDefaults(source)))
 assert.equal(artifact.format,'portable-array-binding-defaults/2')
 assert.deepEqual(runBindingDefaults(artifact),{result:[a,b],trace:[]})
 const observed=source.replace('a=3','a=(observe("a"),3)').replace('b=a+4','b=(observe("b"),a+4)')
 assert.deepEqual(runBindingDefaults(lowerBindingDefaults(observed)),{result:[a,b],trace:['a','b']})
 assert.throws(()=>lowerBindingDefaults(source.replace('b=a+4','b=b+4')),/Outside/)
 assert.throws(()=>runBindingDefaults({...artifact,holes:3}),/Outside/)
 assert.throws(()=>runBindingDefaults(artifact,false),/Outside/)
})

test('array length redefinition deletes higher slots, stops at protected slot and locks when requested',async()=>{
 const {lowerProtectedArrayLength,runProtectedArrayLength}=await import('./portable-array-spread.mjs')
 const input=`export function run(reflect,writable){
   const a=[1,2,3,4];
   Object.defineProperty(a,'1',{configurable:false});
   let outcome=null,threw=false;
   if(reflect)outcome=Reflect.defineProperty(a,'length',{value:0,writable:writable});
   else try{Object.defineProperty(a,'length',{value:0,writable:writable});}catch(e){threw=e instanceof TypeError;}
   const stopped=[a.length,1 in a,2 in a,3 in a,Object.getOwnPropertyDescriptor(a,'length').writable];
   let blocked=false;
   try{a.length=3;}catch(e){blocked=e instanceof TypeError;}
   return [outcome,threw,stopped,blocked,a.length,2 in a,a[1]];
 }`
 function native(reflect,writable){
   const a=[1,2,3,4]
   Object.defineProperty(a,'1',{configurable:false})
   let outcome=null,threw=false
   if(reflect)outcome=Reflect.defineProperty(a,'length',{value:0,writable:writable})
   else try{Object.defineProperty(a,'length',{value:0,writable:writable})}catch(e){threw=e instanceof TypeError}
   const stopped=[a.length,1 in a,2 in a,3 in a,Object.getOwnPropertyDescriptor(a,'length').writable]
   let blocked=false
   try{a.length=3}catch(e){blocked=e instanceof TypeError}
   return [outcome,threw,stopped,blocked,a.length,2 in a,a[1]]
 }
 const plan=JSON.parse(JSON.stringify(lowerProtectedArrayLength(input)))
 for(const reflect of [false,true])for(const writable of [false,true])
   assert.deepEqual(runProtectedArrayLength(plan,reflect,writable),native(reflect,writable))
 assert.throws(()=>lowerProtectedArrayLength(input.replace('configurable:false','configurable:true')),/Outside/)
 assert.throws(()=>runProtectedArrayLength(plan,true,0),/Outside/)
})

test('indexed definitions update length or fail when length is locked, while existing writable index still updates',async()=>{
 const {lowerArrayIndexDefine,runArrayIndexDefine}=await import('./portable-array-spread.mjs')
 const input=`export function run(writable){
   const a=[11];
   Object.defineProperty(a,'length',{writable:writable});
   const reflected=Reflect.defineProperty(a,'2',{value:12,configurable:true});
   let threw=false,assignmentThrew=false;
   try{Object.defineProperty(a,'3',{value:13,configurable:true});}catch(e){threw=e instanceof TypeError;}
   try{a[4]=14;}catch(e){assignmentThrew=e instanceof TypeError;}
   a[0]=15;
   const reflectedDescriptor=Object.getOwnPropertyDescriptor(a,'2'),ordinaryDescriptor=Object.getOwnPropertyDescriptor(a,'4');
   return [reflected,threw,assignmentThrew,a.length,1 in a,2 in a,3 in a,4 in a,a[0],
     reflectedDescriptor===undefined?null:reflectedDescriptor.writable,ordinaryDescriptor===undefined?null:ordinaryDescriptor.writable];
 }`
 function native(writable){
  const a=[11]
  Object.defineProperty(a,'length',{writable})
  const reflected=Reflect.defineProperty(a,'2',{value:12,configurable:true})
  let threw=false,assignmentThrew=false
  try{Object.defineProperty(a,'3',{value:13,configurable:true})}catch(e){threw=e instanceof TypeError}
  try{a[4]=14}catch(e){assignmentThrew=e instanceof TypeError}
  a[0]=15
  const reflectedDescriptor=Object.getOwnPropertyDescriptor(a,'2'),ordinaryDescriptor=Object.getOwnPropertyDescriptor(a,'4')
  return [reflected,threw,assignmentThrew,a.length,1 in a,2 in a,3 in a,4 in a,a[0],
    reflectedDescriptor===undefined?null:reflectedDescriptor.writable,ordinaryDescriptor===undefined?null:ordinaryDescriptor.writable]
 }
 const plan=JSON.parse(JSON.stringify(lowerArrayIndexDefine(input)))
 for(const writable of [false,true])assert.deepEqual(runArrayIndexDefine(plan,writable),native(writable))
 assert.throws(()=>lowerArrayIndexDefine(input.replace("Reflect.defineProperty(a,'2'","Reflect.defineProperty(a,'02'")),/Outside/)
 assert.throws(()=>runArrayIndexDefine({...plan,reflected:{}},true),/Outside/)
})
