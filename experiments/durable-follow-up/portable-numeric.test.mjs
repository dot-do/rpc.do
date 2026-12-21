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

test('cross-type scalar comparisons follow native exact language semantics',()=>{
  const cases=[
    ['9007199254740993n==9007199254740993',9007199254740993n==9007199254740993],
    ['9007199254740993n>9007199254740993',9007199254740993n>9007199254740993],
    ['9007199254740993n=="9007199254740993"',9007199254740993n=="9007199254740993"],
    ['9007199254740993n<"9007199254740994"',9007199254740993n<"9007199254740994"],
    ['2n<2.5',2n<2.5],['-2n>-2.5',-2n>-2.5],['2n==2.5',2n==2.5],
    ['0n==-0',0n==-0],['0n==0/0',0n==0/0],['0n>0/0',0n>0/0],
    ['2n<"2.5"',2n<"2.5"],['0n==""',0n==""],['2n=="  +2  "',2n=="  +2  "],
    ['2<"2.5"',2<"2.5"],['"10"<"2"',"10"<"2"],
  ]
  for(const [expr,value] of cases)assert.deepEqual(model(expr),normal({type:'boolean',value}),expr)
  for(const expr of ['1n<{}','+"2"','"2"+3','(2<3)<4'])assert.throws(()=>model(expr),/Outside/)
})

test('legacy artifact remains readable without admitting v2-only operators or operand types',()=>{
  assert.deepEqual(runNumeric({format:'portable-numeric/1',code:['===',['number','2'],['bigint','2']]}),
    normal({type:'boolean',value:false}))
  assert.throws(()=>runNumeric({format:'portable-numeric/1',code:['<',['number','2'],['bigint','3']]}),/Outside/)
  assert.throws(()=>runNumeric({format:'portable-numeric/2',code:['==',['+',['string','2'],['number','3']],['number','5']]}),/Outside/)
})

test('explicit Number and String calls coerce primitive arguments without losing tagged distinctions',()=>{
 const nativeCases=[
  ['Number(null)',Number(null)],['Number(undefined)',Number(undefined)],['Number(true)',Number(true)],
  ['Number(false)',Number(false)],['Number(" \u00a0 0x10 ")',Number(" \u00a0 0x10 ")],
  ['Number("-0")',Number("-0")],['Number("invalid")',Number("invalid")],
  ['Number(9007199254740993n)',Number(9007199254740993n)],
  ['String(-0)',String(-0)],['String(9007199254740993n)',String(9007199254740993n)],
  ['String(false)',String(false)],['String(null)',String(null)],['String(undefined)',String(undefined)],
  ['String(0/0)',String(0/0)],['String((-7n)/2n)',String((-7n)/2n)],
 ]
 const encode=value=>typeof value==='number'&&Object.is(value,-0)?'-0':
   typeof value==='number'&&!Number.isFinite(value)?String(value):value
 for(const [expr,value] of nativeCases)assert.deepEqual(model(expr),normal({type:typeof value,value:encode(value)}),expr)
 assert.deepEqual(model('Number(1n+2)'),{kind:'throw',name:'TypeError'})
 for(const expr of ['Number({})','String([])','new Number(0)','Number()','Number(String(2))','Number(true+2)'])
   assert.throws(()=>model(expr),/Outside/)
 assert.throws(()=>runNumeric({format:'portable-numeric/2',code:['Number',['literal',null]]}),/Outside/)
 assert.throws(()=>runNumeric({format:'portable-numeric/3',code:['Number',['literal',{valueOf(){throw Error('must not call')}}]]}),/Outside/)
})

test('Boolean, logical not and typeof preserve scalar falseyness and type',()=>{
 const rows=[
  ['Boolean(undefined)',Boolean(undefined)],['Boolean(null)',Boolean(null)],['Boolean(false)',Boolean(false)],
  ['Boolean(0)',Boolean(0)],['Boolean(-0)',Boolean(-0)],['Boolean(0/0)',Boolean(0/0)],
  ['Boolean("")',Boolean("")],['Boolean("0")',Boolean("0")],['Boolean(0n)',Boolean(0n)],
  ['Boolean(-1n)',Boolean(-1n)],['!undefined',!undefined],['!-0',!-0],['!""',!""],['!" " ',!" "],
  ['typeof null',typeof null],['typeof undefined',typeof undefined],['typeof 0n',typeof 0n],
  ['typeof (0/0)',typeof (0/0)],['typeof true',typeof true],['typeof ""',typeof ""],
 ]
 for(const [expr,value] of rows)assert.deepEqual(model(expr),normal({type:typeof value,value}),expr)
 assert.deepEqual(model('Boolean(1n+2)'),{kind:'throw',name:'TypeError'})
 for(const expr of ['Boolean({})','typeof {}','![]','!!0','Boolean(Number(2))','typeof undeclared'])
   assert.throws(()=>model(expr),/Outside/)
 assert.throws(()=>runNumeric({format:'portable-numeric/3',code:['Boolean',['literal',null]]}),/Outside/)
})

test('closed Object.is SameValue differs from strict equality for NaN and signed zero',()=>{
 const rows=[
  ['Object.is(0/0,0/0)',Object.is(0/0,0/0)],['Object.is(0,-0)',Object.is(0,-0)],
  ['Object.is(-0,-0)',Object.is(-0,-0)],['Object.is(0,0n)',Object.is(0,0n)],
  ['Object.is(9007199254740993n,9007199254740993n)',Object.is(9007199254740993n,9007199254740993n)],
  ['Object.is("0",0)',Object.is("0",0)],['Object.is("abc","abc")',Object.is("abc","abc")],
  ['Object.is(null,undefined)',Object.is(null,undefined)],['Object.is(false,false)',Object.is(false,false)],
 ]
 for(const [expr,value] of rows)assert.deepEqual(model(expr),normal({type:'boolean',value}),expr)
 assert.deepEqual(model('(0/0)===(0/0)'),normal({type:'boolean',value:false}))
 assert.deepEqual(model('0===-0'),normal({type:'boolean',value:true}))
 assert.throws(()=>model('Object.is({}, {})'),/Outside/)
 assert.throws(()=>model('Object.is?.(0,0)'),/Outside/)
 assert.throws(()=>runNumeric({format:'portable-numeric/4',code:['Object.is',['number','0'],['number','0']]}),/Outside/)
})
