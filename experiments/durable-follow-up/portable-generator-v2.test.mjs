import assert from 'node:assert/strict'
import {test} from 'node:test'
import {controlFormat,generatorPlanFormatV2,generatorControlFormatV2,generatorUndefined,lowerGenerator,
  startGenerator,stepGenerator} from './portable-generator.mjs'

test('tagged generator controls and snapshots preserve undefined versus null without changing old readers', () => {
  const legacy = lowerGenerator('export function* run(cell){try{cell=yield cell;yield cell;return cell;}finally{observe(cell);}}')
  const plan={...legacy,format:generatorPlanFormatV2}
  const control=(kind,value,step,format=generatorControlFormatV2)=>({kind,value,step,format})
  const initial=startGenerator(plan,5)
  assert.equal(initial.format,'portable-generator-state/2')
  assert.throws(()=>stepGenerator(plan,initial,control('next',null,0,controlFormat)),/Outside/)
  assert.throws(()=>stepGenerator(legacy,startGenerator(legacy,5),control('next',generatorUndefined,0)),/Outside/)
  const first=stepGenerator(plan,initial,control('next',99,0))
  assert.deepEqual(first.result,{done:false,value:5})
  const missing=stepGenerator(plan,first.state,control('next',generatorUndefined,1))
  assert.deepEqual(missing.result,{done:false,value:generatorUndefined})
  assert.deepEqual(missing.state.frame.cell,generatorUndefined)
  const other=stepGenerator(plan,first.state,control('next',null,1))
  assert.deepEqual(other.result,{done:false,value:null})
  const forged=structuredClone(missing.state);forged.frame.cell=null
  assert.throws(()=>stepGenerator(plan,forged,control('return',null,2)),/Outside/)
  const stopped=stepGenerator(plan,structuredClone(missing.state),control('return',null,2))
  assert.deepEqual(stopped.result,{done:true,value:null})
  assert.deepEqual(stopped.state.observations,[generatorUndefined])
})
