import {test} from 'bun:test'
import assert from 'node:assert/strict'
import {lowerNumeric,runNumeric} from './portable-numeric.mjs'
const source=expr=>`export function run(){return ${expr};}`
const model=expr=>runNumeric(JSON.parse(JSON.stringify(lowerNumeric(source(expr)))))
const normal=value=>({kind:'normal',value})

test('BigInt and Number arithmetic preserve type, precision and normal special values',()=>{
  const big=9007199254740993n+4n
  assert.deepEqual(model('9007199254740993n+4n'),normal({type:'bigint',value:String(big)}))
  assert.deepEqual(model('-7n/2n'),normal({type:'bigint',value:String(-7n/2n)}))
  assert.deepEqual(model('2n===2'),normal({type:'boolean',value:2n===2}))
  assert.deepEqual(model('1/-0'),normal({type:'number',value:'-Infinity'}))
  assert.deepEqual(model('-0'),normal({type:'number',value:'-0'}))
  assert.deepEqual(model('0/0'),normal({type:'number',value:'NaN'}))
  assert.deepEqual(model('(0/0)===(0/0)'),normal({type:'boolean',value:false}))
})

test('mixed operation and BigInt zero divisor are language throws, distinct from profile failures',()=>{
  const native=(operation)=>{try{operation()}catch(e){return {kind:'throw',name:e.name}}}
  assert.deepEqual(model('1n+2'),native(()=>1n+2))
  assert.deepEqual(model('1n/0n'),native(()=>1n/0n))
  assert.throws(()=>model('1n**200n'),/Outside/)
  assert.throws(()=>runNumeric({format:'portable-numeric/1',code:['bigint','01']}),/Outside/)
  assert.throws(()=>model('1n+"2"'),/Outside/)
  assert.throws(()=>model('(1n===2n)+3'),/Outside/)
  assert.throws(()=>model(Array(4).fill('123456789123456789123456n').join('*')),/Outside/)
})
