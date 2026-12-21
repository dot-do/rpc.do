import assert from 'node:assert/strict'
import { test } from 'node:test'
import { controlFormat, lowerGenerator, startGenerator, stepGenerator } from './portable-generator.mjs'

const source='export function* run(cell){try{cell=yield cell; yield cell+1; return cell;}finally{observe(cell);}}'
const clone=(x)=>JSON.parse(JSON.stringify(x))
const control=(kind,value,state)=>({format:controlFormat,kind,step:state.journal.length,value})
test('generator resumes scalar arguments and retains terminal done semantics',()=>{
  const plan=clone(lowerGenerator(source))
  const nativeTape=[]
  function* native(cell){try{cell=yield cell;yield cell+1;return cell}finally{nativeTape.push(cell)}}
  const nativeState=native(4)
  let state=startGenerator(plan,4)
  for(const [kind,value] of [['next',99],['next',8],['next',9],['next',10]]){
    const expected=nativeState[kind](value)
    if(expected.value===undefined)expected.value={kind:'undefined'}
    const next=stepGenerator(plan,clone(state),control(kind,value,state))
    assert.deepEqual(next.result,expected)
    assert.deepEqual(next.state.observations,nativeTape)
    if(next.state.frame.status==='yield'){
      assert.throws(()=>stepGenerator(plan,clone(next.state),control('next',0,state)),/Outside/)
      const bad=clone(next.state);bad.frame.cell++
      assert.throws(()=>stepGenerator(plan,bad,control('next',0,bad)),/Outside/)
    }
    state=next.state
  }
})
test('forced return runs finally only after entry and cannot resume stopped generator',()=>{
  const plan=lowerGenerator(source)
  for(const started of [false,true]){
    const tape=[]
    function* native(cell){try{cell=yield cell;yield cell+1;return cell}finally{tape.push(cell)}}
    const n=native(4)
    let state=startGenerator(plan,4)
    if(started){n.next(0);state=stepGenerator(plan,state,control('next',0,state)).state}
    const stopped=stepGenerator(plan,clone(state),control('return',7,state))
    assert.deepEqual(stopped.result,n.return(7))
    assert.deepEqual(stopped.state.observations,tape)
    const repeat=stepGenerator(plan,clone(stopped.state),control('next',0,stopped.state))
    assert.deepEqual(repeat.result,{done:true,value:{kind:'undefined'}})
    assert.deepEqual(repeat.state,stopped.state)
  }
  for(const bad of [source.replace('yield cell','yield* cell'),source.replace('observe(cell)','pause(cell)')])
    assert.throws(()=>lowerGenerator(bad),/Outside/)
})

test('owned generator throw enters catch only after suspension and may yield again',()=>{
  const caught=lowerGenerator('export function* run(cell){try{cell=yield cell;return cell;}catch(error){cell=yield error;return cell;}finally{observe(cell);}}')
  const uncaught=lowerGenerator(source)
  for(const [caseName,plan,sequence] of [
    ['start',caught,[['throw',6],['next',0]]],
    ['caught',caught,[['next',0],['throw',6],['next',9],['next',0]]],
    ['competing',caught,[['next',0],['throw',6],['throw',9]]],
    ['uncaught',uncaught,[['next',0],['throw',6],['next',0]]],
  ]){
    const tape=[]
    function* handler(cell){try{cell=yield cell;return cell}catch(error){cell=yield error;return cell}finally{tape.push(cell)}}
    function* plain(cell){try{cell=yield cell;yield cell+1;return cell}finally{tape.push(cell)}}
    const native=(caseName==='uncaught'?plain:handler)(4)
    let state=startGenerator(plan,4)
    let stale
    for(const [kind,value] of sequence){
      let expected
      try{
        expected=native[kind](value)
        if(expected.value===undefined)expected.value={kind:'undefined'}
      }catch(error){expected={done:true,throw:error}}
      const request=control(kind,value,state)
      if(stale)assert.throws(()=>stepGenerator(plan,clone(state),stale),/Outside/)
      const next=stepGenerator(plan,clone(state),request)
      assert.deepEqual(next.result,expected)
      assert.deepEqual(next.state.observations,tape)
      if(caseName==='caught'&&kind==='throw'){
        assert.equal(next.state.frame.error,6)
        assert.equal(next.state.frame.status,'yield')
        const bad=clone(next.state);bad.frame.error=7
        assert.throws(()=>stepGenerator(plan,bad,control('next',9,next.state)),/Outside/)
      }
      stale=next.state.journal.length>state.journal.length?request:undefined
      state=next.state
    }
  }
})

test('yielding finally retains pending completion unless a new abrupt control replaces it',()=>{
  const plan=clone(lowerGenerator('export function* run(cell){try{yield cell;return cell;}finally{cell=yield cell+1;observe(cell);}}'))
  for(const [start,end] of [
    [['next',0],['next',8]],[['return',7],['next',8]],[['throw',6],['next',8]],
    [['return',7],['throw',9]],[['throw',6],['return',9]],
  ]){
    const tape=[]
    function* native(cell){try{yield cell;return cell}finally{cell=yield cell+1;tape.push(cell)}}
    const n=native(4)
    let state=startGenerator(plan,4)
    for(const [kind,value] of [['next',99],start,end,['next',0]]){
      let expected
      try{
        expected=n[kind](value)
        if(expected.value===undefined)expected.value={kind:'undefined'}
      }catch(error){expected={done:true,throw:error}}
      const stepped=stepGenerator(plan,clone(state),control(kind,value,state))
      assert.deepEqual(stepped.result,expected)
      assert.deepEqual(stepped.state.observations,tape)
      state=stepped.state
      if(state.frame.status==='cleanupYield'){
        const forged=clone(state);forged.frame.pending.value=123
        assert.throws(()=>stepGenerator(plan,forged,control('next',8,state)),/Outside/)
      }
    }
  }
})

test('bounded yield-star forwards next and return through a replayed delegate frame',()=>{
  for(const [yieldCleanup,sequence] of [
    [false,[['next',0],['next',8],['next',0]]],
    [false,[['next',0],['return',7],['next',0]]],
    [true,[['next',0],['return',7],['next',9],['next',0]]],
    [true,[['next',0],['return',7],['return',9],['next',0]]],
  ]){
    const cleanup=yieldCleanup?'cell=yield cell+1;':''
    const plan=clone(lowerGenerator('export function* run(cell){function* inner(cell){try{cell=yield cell;return cell+2;}finally{'+cleanup+
      'observe(cell);}}try{cell=yield* inner(cell);return cell+1;}finally{observe(cell);}}'))
    const tape=[]
    function* inner(cell){try{cell=yield cell;return cell+2}finally{if(yieldCleanup)cell=yield cell+1;tape.push(cell)}}
    function* outer(cell){try{cell=yield* inner(cell);return cell+1}finally{tape.push(cell)}}
    const native=outer(4)
    let state=startGenerator(plan,4)
    for(const [kind,value] of sequence){
      const expected=native[kind](value)
      if(expected.value===undefined)expected.value={kind:'undefined'}
      const next=stepGenerator(plan,clone(state),control(kind,value,state))
      assert.deepEqual(next.result,expected)
      assert.deepEqual(next.state.observations,tape)
      if(next.state.frame.delegate){
        const bad=clone(next.state);bad.frame.delegate.frame.cell++
        assert.throws(()=>stepGenerator(plan,bad,control('next',0,next.state)),/Outside/)
        assert.throws(()=>stepGenerator(plan,clone(next.state),{...control('throw',9,next.state),step:-1}),/Outside/)
      }
      state=next.state
    }
  }
})

test('delegated throw yields in the inner catch or escapes to outer cleanup and catch',()=>{
  for(const [innerCatch,outerCatch,controls] of [
    [true,false,[['next',0],['throw',6],['next',9]]],
    [true,false,[['next',0],['throw',6],['throw',9]]],
    [false,false,[['next',0],['throw',6],['next',9]]],
    [false,true,[['next',0],['throw',6],['next',9]]],
  ]){
    const handler='catch(error){cell=yield error;return cell+2;}'
    const plan=clone(lowerGenerator('export function* run(cell){function* inner(cell){try{yield cell;return cell;}'+(innerCatch?handler:'')+
      'finally{observe(cell);}}try{cell=yield* inner(cell);return cell+1;}'+(outerCatch?handler:'')+'finally{observe(cell);}}'))
    const tape=[]
    function* caught(cell){try{yield cell;return cell}catch(error){cell=yield error;return cell+2}finally{tape.push(cell)}}
    function* plain(cell){try{yield cell;return cell}finally{tape.push(cell)}}
    function* outerCaught(cell){try{cell=yield* inner(cell);return cell+1}catch(error){cell=yield error;return cell+2}finally{tape.push(cell)}}
    function* outerPlain(cell){try{cell=yield* inner(cell);return cell+1}finally{tape.push(cell)}}
    const inner=innerCatch?caught:plain
    const native=(outerCatch?outerCaught:outerPlain)(4)
    let state=startGenerator(plan,4)
    for(const [kind,value] of controls){
      let expected
      try{expected=native[kind](value);if(expected.value===undefined)expected.value={kind:'undefined'}}
      catch(error){expected={done:true,throw:error}}
      const next=stepGenerator(plan,clone(state),control(kind,value,state))
      assert.deepEqual(next.result,expected)
      assert.deepEqual(next.state.observations,tape)
      if(kind==='throw'&&next.state.frame.delegate){
        const forged=clone(next.state);forged.frame.delegate.frame.error=17
        assert.throws(()=>stepGenerator(plan,forged,control('next',0,next.state)),/Outside/)
      }
      state=next.state
    }
  }
})
