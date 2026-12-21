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
