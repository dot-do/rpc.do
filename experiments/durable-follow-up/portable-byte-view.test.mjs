import {test} from 'bun:test'
import assert from 'node:assert/strict'
import {lowerByteView,runByteView} from './portable-byte-view.mjs'

const source=`export function run(){
 const buffer=new ArrayBuffer(4), whole=new Uint8Array(buffer), sub=new Uint8Array(buffer,1,2);
 whole[1]=257;
 sub[1]=-1;
 sub[2]=13;
 return [whole[1],whole[2],whole[3],sub[0],sub[1],sub[2],sub.byteOffset,sub.length];
}`
test('byte views alias their one buffer, wrap assignments, and ignore out-of-range index writes',()=>{
 const buffer=new ArrayBuffer(4),whole=new Uint8Array(buffer),sub=new Uint8Array(buffer,1,2)
 whole[1]=257;sub[1]=-1;sub[2]=13
 const plan=JSON.parse(JSON.stringify(lowerByteView(source)))
 assert.deepEqual(runByteView(plan),{bytes:Array.from(whole),result:[whole[1],whole[2],whole[3],sub[0],sub[1],
   sub[2]===undefined?{kind:'undefined'}:sub[2],sub.byteOffset,sub.length]})
 assert.deepEqual(runByteView(lowerByteView(source.replace('257','-257'))).result.slice(0,2),[255,255])
 assert.throws(()=>lowerByteView(source.replace('ArrayBuffer(4)','SharedArrayBuffer(4)')),/Outside/)
 assert.throws(()=>lowerByteView(source.replace('buffer,1,2','buffer,3,2')),/Outside/)
 assert.throws(()=>runByteView({...plan,length:129}),/Outside/)
 const forged=structuredClone(plan);forged.writes[0][0]=-1
 assert.throws(()=>runByteView(forged),/Outside/)

})
