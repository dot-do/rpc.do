import {test} from 'bun:test'
import assert from 'node:assert/strict'
import {lowerSymbol,runSymbol} from './portable-symbol.mjs'

test('symbols compare by identity, not equal descriptions; registry is modeled scope only',()=>{
  const source=`export function run(){
    const a=Symbol('fixture'), b=Symbol('fixture'), c=Symbol.for('fixture'), d=Symbol.for('fixture');
    return [a===b,c===d,a===c,Symbol.keyFor(a),Symbol.keyFor(c)];
  }`
  const a=Symbol('fixture'), b=Symbol('fixture'), c=Symbol.for('fixture'), d=Symbol.for('fixture')
  const tag=value=>value===undefined?{kind:'undefined'}:value
  const artifact=JSON.parse(JSON.stringify(lowerSymbol(source)))
  assert.deepEqual(runSymbol(artifact),[a===b,c===d,a===c,tag(Symbol.keyFor(a)),tag(Symbol.keyFor(c))])
  assert.deepEqual(runSymbol(lowerSymbol(source.replace("d=Symbol.for('fixture')","d=Symbol.for('other')"))),
    [false,false,false,{kind:'undefined'},'fixture'])
  assert.throws(()=>lowerSymbol(source.replace('Symbol.for','Symbol.other')),/Outside/)
  assert.throws(()=>lowerSymbol(source.replace('a===b','a==b')),/Outside/)
  const evil=JSON.parse(JSON.stringify(artifact))
  evil.decls[0][1]={toString(){throw Error('must not enter coercion')}}
  assert.throws(()=>runSymbol(evil),/Outside/)
})
