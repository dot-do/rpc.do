import { test } from 'bun:test'
import assert from 'node:assert/strict'
import { compareGroundScalars, groundTagFields, groundUndefined, isGroundUndefined } from './ground-scalar-tag.mjs'
import { admitSpecialNumber, decodeSpecialNumber } from './portable-special-number.mjs'
import { decodeCompletionPrimitive, encodeCompletionPrimitive, isCompletionPrimitivePayload } from './owned-completion-value.mjs'
import { generatorUndefined, isGeneratorUndefined } from './portable-generator.mjs'

test('bounded completion adapter consumes the same Values and generator ground tags without changing old encodings',()=>{
  const need=ok=>{if(!ok)throw Error('unadmitted codec value')}
  const values={kind:'number-special',value:'negative-zero'}
  assert.deepEqual(admitSpecialNumber(values,need),values)
  assert.equal(generatorUndefined,groundUndefined)
  assert.equal(isGeneratorUndefined({kind:'undefined'}),true)
  assert.equal(isGroundUndefined({kind:'undefined'}),true)
  const legacy=encodeCompletionPrimitive(undefined),exact=encodeCompletionPrimitive(-0,true)
  assert.deepEqual(legacy,['completion-primitive','undefined'])
  assert.deepEqual(exact,['completion-primitive','number-special',values])
  assert.equal(isCompletionPrimitivePayload(exact),false)
  assert.equal(isCompletionPrimitivePayload(['completion-primitive','number',-0],true),false)
  assert.equal(Object.is(decodeCompletionPrimitive(exact,true),-0),true)
  assert.equal(compareGroundScalars('strict-equality',decodeSpecialNumber(admitSpecialNumber(values,need)),0),true)
  assert.equal(compareGroundScalars('same-value',decodeCompletionPrimitive(exact,true),0),false)
  assert.equal(compareGroundScalars('same-value',decodeCompletionPrimitive(exact,true),-0),true)
  let getterCalls=0
  const getter={kind:'number-special',get value(){getterCalls++;return 'negative-zero'}}
  const proxy=new Proxy(values,{getOwnPropertyDescriptor(){throw Error('Unexpected trap')}})
  assert.equal(groundTagFields(proxy,['kind','value']),null)
  assert.throws(()=>admitSpecialNumber(getter,need),/unadmitted/)
  assert.equal(getterCalls,0)
})
