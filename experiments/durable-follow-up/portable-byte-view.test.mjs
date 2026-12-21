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

test('DataView byte order shares backing with Uint8Array and bounds failures are catchable',async()=>{
 const {lowerDataView,runDataView}=await import('./portable-byte-view.mjs')
 const source=`export function run(){
   const buffer=new ArrayBuffer(5), whole=new Uint8Array(buffer), view=new DataView(buffer,1,3);
   view.setUint16(0,4660,true);
   const little=view.getUint16(0,true),big=view.getUint16(0,false);
   let readFailed=false,writeFailed=false;
   try{view.getUint16(2,false);}catch(error){readFailed=error instanceof RangeError;}
   try{view.setUint16(2,999,false);}catch(error){writeFailed=error instanceof RangeError;}
   return [little,big,whole[1],whole[2],whole[5],readFailed,writeFailed,view.byteOffset,view.byteLength];
 }`
 const buffer=new ArrayBuffer(5),whole=new Uint8Array(buffer),view=new DataView(buffer,1,3)
 view.setUint16(0,4660,true)
 const little=view.getUint16(0,true),big=view.getUint16(0,false)
 let readFailed=false,writeFailed=false
 try{view.getUint16(2,false)}catch(error){readFailed=error instanceof RangeError}
 try{view.setUint16(2,999,false)}catch(error){writeFailed=error instanceof RangeError}
 const artifact=JSON.parse(JSON.stringify(lowerDataView(source)))
 assert.deepEqual(runDataView(artifact),{bytes:Array.from(whole),result:[little,big,whole[1],whole[2],
   {kind:'undefined'},readFailed,writeFailed,view.byteOffset,view.byteLength]})
 assert.deepEqual(runDataView(lowerDataView(source.replace('4660,true','4660,false'))).result.slice(0,4),[13330,4660,18,52])
 assert.deepEqual(runDataView(lowerDataView(source.replace('getUint16(2,false)','getUint16(1,false)')
   .replace('setUint16(2,999,false)','setUint16(1,999,false)'))),{
     bytes:[0,52,3,231,0],result:[4660,13330,52,3,{kind:'undefined'},false,false,1,3]})
 assert.throws(()=>lowerDataView(source.replace('true);','Boolean(1));')),/Outside/)
 assert.throws(()=>runDataView({...artifact,write:[0,10,1]}),/Outside/)
})

test('fixed and length-tracking views differ on shrink; regrowth never restores discarded bytes',async()=>{
 const {lowerResizableView,runResizableView}=await import('./portable-byte-view.mjs')
 const source=`export function run(){
   const buffer=new ArrayBuffer(4,{maxByteLength:8});
   const whole=new Uint8Array(buffer),fixed=new Uint8Array(buffer,1,3),tracking=new Uint8Array(buffer,1);
   whole[1]=7;whole[3]=99;
   const before=[fixed.length,fixed.byteOffset,fixed[0],tracking.length,tracking[0]];
   buffer.resize(2);
   const shrunk=[fixed.length,fixed.byteOffset,fixed[0],tracking.length,tracking[0]];
   fixed[0]=9;tracking[0]=8;
   buffer.resize(4);
   return [before,shrunk,[fixed.length,fixed.byteOffset,fixed[0],fixed[2],tracking.length,tracking[0],tracking[2]]];
 }`
 const buffer=new ArrayBuffer(4,{maxByteLength:8})
 const whole=new Uint8Array(buffer),fixed=new Uint8Array(buffer,1,3),tracking=new Uint8Array(buffer,1)
 whole[1]=7;whole[3]=99
 const before=[fixed.length,fixed.byteOffset,fixed[0],tracking.length,tracking[0]]
 buffer.resize(2)
 const shrunk=[fixed.length,fixed.byteOffset,fixed[0],tracking.length,tracking[0]]
 fixed[0]=9;tracking[0]=8
 buffer.resize(4)
 const grown=[fixed.length,fixed.byteOffset,fixed[0],fixed[2],tracking.length,tracking[0],tracking[2]]
 const plan=JSON.parse(JSON.stringify(lowerResizableView(source)))
 const encode=arr=>arr.map(x=>x===undefined?{kind:'undefined'}:x)
 assert.deepEqual(runResizableView(plan),{bytes:Array.from(whole),result:[encode(before),encode(shrunk),encode(grown)]})
 assert.throws(()=>lowerResizableView(source.replace('resize(4)','resize(9)')),/Outside/)
 assert.throws(()=>runResizableView({...plan,max:2}),/Outside/)
 assert.throws(()=>lowerResizableView(source.replace('buffer.resize(2)','buffer.transfer(2)')),/Outside/)
})
