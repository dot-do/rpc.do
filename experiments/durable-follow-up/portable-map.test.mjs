import {test} from 'bun:test'
import assert from 'node:assert/strict'
import {lowerMap,runMap} from './portable-map.mjs'

test('Map SameValueZero, insertion order, and key type survive portable lowering',()=>{
 const source=`export function run(){
   const m=new Map();
   m.set(NaN,'first');
   m.set(-0,'zero');
   m.set('0','string');
   m.set(7,'tail');
   m.set(0,'updated');
   m.set(NaN,'second');
   m.delete('0');
   m.set('0','reinserted');
   return [m.size,m.get(-0),m.get(NaN),m.has('0'),m.get('missing'),Array.from(m.keys())];
 }`
 const plan=JSON.parse(JSON.stringify(lowerMap(source)))
 const m=new Map()
 m.set(NaN,'first')
 m.set(-0,'zero')
 m.set('0','string')
 m.set(7,'tail')
 m.set(0,'updated')
 m.set(NaN,'second')
 m.delete('0')
 m.set('0','reinserted')
 const tag=v=>Number.isNaN(v)?{kind:'nan'}:v===undefined?{kind:'undefined'}:v
 const keys=Array.from(m.keys())
 assert.equal(Object.is(keys[1],0),true)
 assert.deepEqual(runMap(plan),[m.size,m.get(-0),m.get(NaN),m.has('0'),tag(m.get('missing')),keys.map(tag)])
 assert.throws(()=>lowerMap(source.replace('m.set(NaN,','m.set({},')),/Outside/)
 assert.throws(()=>lowerMap(source.replace('new Map()','new Map(injected)')),/Outside/)
 assert.throws(()=>runMap({...plan,opaque:true}),/Outside/)
 assert.deepEqual(runMap(lowerMap(`export function run(){
   const m=new Map();m.set(-0,-0);return [m.get(0),Array.from(m.keys())];
 }`)),[{kind:'negative-zero'},[0]])
 const forged=structuredClone(plan)
 forged.writes[0][1]=['number',NaN]
 assert.throws(()=>runMap(forged),/Outside/)
})

test('same-shaped object keys differ by identity and a source alias updates one key',()=>{
 const source=`export function run(){
   const m=new Map();
   const a={n:4}, b={n:4}, alias=a;
   m.set(a,'a');
   m.set(b,'b');
   m.set(alias,'update');
   return [m.size,m.get(a),m.get(b),m.get(alias),m.has(alias),Array.from(m.keys())];
 }`
 const a={n:4},b={n:4},alias=a,m=new Map()
 m.set(a,'a');m.set(b,'b');m.set(alias,'update')
 const plan=JSON.parse(JSON.stringify(lowerMap(source)))
 const expected=[m.size,m.get(a),m.get(b),m.get(alias),m.has(alias),
  Array.from(m.keys(),key=>({kind:'object-key',id:key===a?0:1}))]
 assert.deepEqual(runMap(plan),expected)
 assert.deepEqual(runMap(plan),expected)
 assert.throws(()=>lowerMap(source.replace('alias=a','alias=injected')),/Outside/)
 assert.throws(()=>lowerMap(source.replace("m.set(a,'a')","m.set(a,b)")),/Outside/)
 const forged=structuredClone(plan);forged.writes[0][1]=['ref',20]
 assert.throws(()=>runMap(forged),/Outside/)
})

test('live Map iterator skips deleted key and sees append/reinsert after owned pause',async()=>{
 const {lowerMapIterator,beginMapIterator,finishMapIterator}=await import('./portable-map.mjs')
 const source=`export async function run(){
   const m=new Map();
   m.set('a',1);m.set('b',2);m.set('c',3);
   const it=m.keys();
   const first=it.next().value;
   const key=await pause('append');
   m.delete('b');
   m.set('b',4);
   m.set(key,5);
   return [first,it.next().value,it.next().value,it.next().value,it.next().done];
 }`
 const m=new Map([['a',1],['b',2],['c',3]])
 const it=m.keys(),first=it.next().value
 const plan=JSON.parse(JSON.stringify(lowerMapIterator(source)))
 const initial=beginMapIterator(plan)
 assert.deepEqual(initial.request,{id:0,label:'append'})
 assert.equal(initial.cursor,1)
 assert.deepEqual(initial.entries.map(x=>x.key),['a','b','c'])
 const key=await Promise.resolve(9)
 m.delete('b');m.set('b',4);m.set(key,5)
 assert.deepEqual(finishMapIterator(plan,JSON.parse(JSON.stringify(initial)),{id:0,value:key}),
   [first,it.next().value,it.next().value,it.next().value,it.next().done])
 assert.throws(()=>finishMapIterator(plan,{...initial,cursor:0},{id:0,value:key}),/Outside/)
 assert.throws(()=>finishMapIterator(plan,initial,{id:1,value:key}),/Outside/)
 const changed=structuredClone(plan);changed.values[4]=99
 assert.throws(()=>finishMapIterator(changed,initial,{id:0,value:key}),/Outside/)
 assert.throws(()=>lowerMapIterator(source.replace('m.keys()','m.entries()')),/Outside/)
})
