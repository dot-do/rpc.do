import {test} from 'bun:test'
import assert from 'node:assert/strict'
import {lowerRegExp,runRegExp} from './portable-regexp.mjs'
const source=`export function run(){
 const a=/ab/g,alias=a,fresh=/ab/g;
 return [a.test('zabab'),alias.lastIndex,alias.test('zabab'),a.lastIndex,fresh.lastIndex,fresh.test('no'),alias.test('zabab'),a.lastIndex];
}`
test('literal RegExp uses shared state by alias and fresh allocation for each literal',()=>{
 const a=/ab/g,alias=a,fresh=/ab/g
 const plan=JSON.parse(JSON.stringify(lowerRegExp(source)))
 const expected=[a.test('zabab'),alias.lastIndex,alias.test('zabab'),a.lastIndex,fresh.lastIndex,fresh.test('no'),alias.test('zabab'),a.lastIndex]
 assert.deepEqual(runRegExp(plan),expected)
 assert.deepEqual(runRegExp(plan),expected)
 const sticky=lowerRegExp(source.replaceAll('/ab/g','/ab/y'))
 const b=/ab/y,ref=b,other=/ab/y
 assert.deepEqual(runRegExp(sticky),[b.test('zabab'),ref.lastIndex,ref.test('zabab'),b.lastIndex,
   other.lastIndex,other.test('no'),ref.test('zabab'),b.lastIndex])
 assert.deepEqual(runRegExp(lowerRegExp(source.replaceAll('/ab/g','/ab/y').replaceAll('zabab','abab'))),
   [true,2,true,4,0,false,false,0])
 for(const invalid of ['/a+/g','/(a+)+/g','/x/i','/x/gy','/a[b]/y'])
   assert.throws(()=>lowerRegExp(source.replace('/ab/g',invalid)),/Outside/)
 assert.throws(()=>lowerRegExp(source.replace('a.test','a.exec')),/Outside/)
 const forged=JSON.parse(JSON.stringify(plan))
 forged.bindings[0][1]='(a+)+'
 assert.throws(()=>runRegExp(forged),/Outside/)
 forged.bindings[0]=['alias',1]
 assert.throws(()=>runRegExp(forged),/Outside/)
})
