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
