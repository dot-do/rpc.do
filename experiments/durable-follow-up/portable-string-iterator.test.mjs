import {test} from 'bun:test'
import assert from 'node:assert/strict'
import {lowerStringIterator,runStringIterator} from './portable-string-iterator.mjs'

const source=value=>`export function run(){
 const s=${JSON.stringify(value)};
 const parts=[...s];
 return [s.length,s[1].charCodeAt(0),parts.length,parts.map(x=>[x.length,x.codePointAt(0)]),s[2].charCodeAt(0)];
}`
test('String spread walks code points while indexing keeps UTF-16 code units',()=>{
 for(const s of ['A😀\uD800X\uDC00','\uDC00\uD800\uDC00\uD800','👩‍💻','A\uD800Z']){
  const parts=[...s]
  const plan=JSON.parse(JSON.stringify(lowerStringIterator(source(s))))
  assert.deepEqual(runStringIterator(plan),
    [s.length,s[1].charCodeAt(0),parts.length,parts.map(x=>[x.length,x.codePointAt(0)]),s[2].charCodeAt(0)])
  assert.equal(plan.units.length,s.length)
 }
 assert.throws(()=>lowerStringIterator(source('AB')),/Outside/)
 assert.throws(()=>lowerStringIterator(source('abc').replace('...s','...foreign')),/Outside/)
 assert.throws(()=>runStringIterator({format:'portable-string-iterator/1',units:[65,65536,66]}),/Outside/)
})
