import {test} from 'bun:test'
import assert from 'node:assert/strict'
import {advanceArrayCursor, drainArrayCursor} from './portable-array-cursor.mjs'

test('Array cursor supports legacy Values slots and rereads trusted indexed port length before each Get', () => {
  const missing = {kind:'undefined'}
  assert.deepEqual(drainArrayCursor({length:2,slots:[{present:false},{present:true,value:7}]},
    {index:0,done:false},missing), [missing,7])
  let length = 1
  const marks = [], cursor = {index:0,done:false}
  const array = {get length() { marks.push('length'); return length }}
  const get = (_ref,index) => { marks.push(index); if (index === 0) length = 2; return index }
  assert.deepEqual(drainArrayCursor(array,cursor,missing,get), [0,1])
  length = 3
  assert.deepEqual(advanceArrayCursor(array,cursor,missing,get), {done:true,value:missing})
  assert.deepEqual(marks, ['length',0,'length',1,'length'])
})
