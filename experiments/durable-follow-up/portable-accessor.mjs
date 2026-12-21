import ts from 'typescript'
import {isDeepStrictEqual,types} from 'node:util'

const format='portable-own-accessor/1'
const logicalFormat='portable-own-accessor/2'
const logicalOps=new Map([[ts.SyntaxKind.QuestionQuestionEqualsToken,'??='],
  [ts.SyntaxKind.BarBarEqualsToken,'||='],[ts.SyntaxKind.AmpersandAmpersandEqualsToken,'&&=']])
const frame='portable-own-accessor-frame/1'
const need=ok=>{if(!ok)throw Error('Outside the portable accessor profile')}
const integer=x=>Number.isSafeInteger(x)&&Math.abs(x)<=1000&&!Object.is(x,-0)
const scalar=x=>integer(x)||x===null||typeof x==='boolean'
const label=x=>typeof x==='string'&&/^[a-z][a-z0-9-]{0,15}$/.test(x)

function parse(source){
  const file=ts.createSourceFile('accessor.mjs',source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)
  need(!file.parseDiagnostics.length)
  return file
}
const grammar=parse(`export async function run(fail){
  const target={
    v:0,
    get p(){if(fail)throw 0;return this.v;},
    set p(n){this.v=n;}
  };
  try {target.p+=await pause('rhs');return target.v;} catch(error){return error;}
}`)
export function lowerAccessor(source){
  need(typeof source==='string'&&source.length<=600)
  const file=parse(source),params=[]
  let op
  function compare(want,got){
    if(want.kind===ts.SyntaxKind.PlusEqualsToken){
      need(got.kind===want.kind||logicalOps.has(got.kind))
      op=logicalOps.get(got.kind)
      return
    }
    if(params.length===0&&ts.isNumericLiteral(want)){
      if(got.kind===ts.SyntaxKind.FalseKeyword){params.push(false);return}
      if(got.kind===ts.SyntaxKind.TrueKeyword){params.push(true);return}
      if(got.kind===ts.SyntaxKind.NullKeyword){params.push(null);return}
    }
    need(want.kind===got.kind)
    if(ts.isNumericLiteral(want)||ts.isStringLiteral(want)){
      need(ts.isStringLiteral(got)?label(got.text):/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
      params.push(ts.isStringLiteral(got)?got.text:Number(got.text))
      return
    }
    const expected=want.getChildren(grammar),actual=got.getChildren(file)
    need(expected.length===actual.length)
    if(ts.isIdentifier(want))need(want.text===got.text)
    for(let i=0;i<expected.length;i++)compare(expected[i],actual[i])
  }
  compare(grammar,file)
  const [initial,reason,requestLabel]=params
  return Object.freeze(planOf({format:op?logicalFormat:format,initial,reason,label:requestLabel,...(op?{op}:{})}))
}

function copy(value,depth=0){
  if(value===null||typeof value==='string'||typeof value==='boolean'||typeof value==='number')return value
  need(depth<5&&value&&typeof value==='object'&&!types.isProxy(value))
  const arr=Array.isArray(value)
  need(arr||[null,Object.prototype].includes(Object.getPrototypeOf(value)))
  const descriptors=Object.getOwnPropertyDescriptors(value)
  const keys=Reflect.ownKeys(descriptors)
  need(keys.length<=10&&keys.every(k=>typeof k==='string'&&Object.hasOwn(descriptors[k],'value')))
  if(arr){
    need(keys.length===value.length+1)
    return Array.from({length:value.length},(_,i)=>{
      need(Object.hasOwn(descriptors,i))
      return copy(descriptors[i].value,depth+1)
    })
  }
  return Object.fromEntries(keys.map(k=>[k,copy(descriptors[k].value,depth+1)]))
}
const exact=(v,s)=>v&&typeof v==='object'&&Object.keys(v).sort().join(',')===s
function planOf(plan){
  const p=copy(plan)
  const literalInt=v=>integer(v)&&v>=0&&v<=999
  need((p?.format===format&&exact(p,'format,initial,label,reason')&&literalInt(p.initial)||
    p?.format===logicalFormat&&exact(p,'format,initial,label,op,reason')&&[...logicalOps.values()].includes(p.op)&&
    (p.initial===null||typeof p.initial==='boolean'||literalInt(p.initial)))&&literalInt(p.reason)&&label(p.label))
  return p
}
export function beginAccessor(plan,fail){
  const p=planOf(plan)
  need(typeof fail==='boolean')
  const heap=[{id:0,v:p.initial}]
  if(fail)return {format:frame,plan:p,heap,trace:['get'],request:null,result:p.reason}
  const old=heap[0].v
  const bypass=p.op==='??='?old!==null:p.op==='||='?Boolean(old):p.op==='&&='?!old:false
  if(bypass)return {format:frame,plan:p,heap,trace:['get'],request:null,result:old}
  return {format:frame,plan:p,heap,trace:['get','rhs'],request:{id:0,label:p.label},prior:old,receiver:0,result:null}
}
export function finishAccessor(plan,checkpoint,delivery){
  const expected=beginAccessor(plan,false)
  need(expected.request&&isDeepStrictEqual(copy(checkpoint),expected))
  const event=copy(delivery)
  need(event?.id===0)
  const {heap,trace}=expected
  if(exact(event,'id,reject')){
    need(integer(event.reject))
    return {format:frame,plan:expected.plan,heap,trace,request:null,result:event.reject}
  }
  need(exact(event,'id,value')&&(expected.plan.op?scalar(event.value):integer(event.value)))
  const receiver=heap[expected.receiver]
  receiver.v=expected.plan.op?event.value:expected.prior+event.value
  trace.push('set')
  return {format:frame,plan:expected.plan,heap,trace,request:null,result:receiver.v}
}
