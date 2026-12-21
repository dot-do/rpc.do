import ts from 'typescript'
import {types} from 'node:util'
import {advanceArrayCursor,drainArrayCursor} from './portable-array-cursor.mjs'

const format='portable-array-spread/1'
const need=ok=>{if(!ok)throw Error('Outside the portable array spread profile')}
const integer=x=>Number.isSafeInteger(x)&&x>=0&&x<=999&&!Object.is(x,-0)
function parse(source){
  const file=ts.createSourceFile('array-spread.mjs',source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)
  need(!file.parseDiagnostics.length)
  return file
}
const grammar=parse(`export function run(){
  const child={n:0};
  const source=[,null,child],alias=source;
  alias.push(child);
  const copy=[...source];
  child.n=0;
  source[1]=0;
  return [0 in source,0 in copy,copy[0]===undefined,copy[1]===null,source.length,copy.length,
    copy[2]===copy[3],copy[2]===child,copy[2].n,source===copy,source[1],copy[1]];
}`)

export function lowerArraySpread(source){
  need(typeof source==='string'&&source.length<=800)
  const file=parse(source),values=[]
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isNumericLiteral(want)){
      const expected=want.getText(grammar)
      if(want.parent.kind===ts.SyntaxKind.PropertyAssignment||
        want.parent.kind===ts.SyntaxKind.BinaryExpression&&want.parent.right===want&&
        want.parent.operatorToken.kind===ts.SyntaxKind.EqualsToken){
        need(/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
        values.push(Number(got.text))
      }else need(got.getText()===expected)
      return
    }
    if(ts.isIdentifier(want))need(want.text===got.text)
    const a=want.getChildren(grammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(grammar,file)
  const [initial,next,sourceWrite]=values
  need(values.length===3)
  return Object.freeze({format,initial,next,sourceWrite})
}

function fields(plan,keys){
  need(plan&&typeof plan==='object'&&!types.isProxy(plan)&&[Object.prototype,null].includes(Object.getPrototypeOf(plan)))
  const d=Object.getOwnPropertyDescriptors(plan)
  need(Reflect.ownKeys(d).length===keys.length&&keys.every(k=>d[k]&&Object.hasOwn(d[k],'value')))
  return keys.map(k=>d[k].value)
}
function admit(plan){
  const [version,initial,next,sourceWrite]=fields(plan,['format','initial','next','sourceWrite'])
  need(version===format&&[initial,next,sourceWrite].every(integer))
  return {initial,next,sourceWrite}
}

export function runArraySpread(plan){
  const p=admit(plan)
  const record={id:0,n:p.initial}
  const ref=Object.freeze({id:record.id}),undefinedValue=Object.freeze({kind:'undefined'})
  const slot=value=>({present:true,value})
  const source={id:1,length:3,slots:[{present:false},slot(null),slot(ref)]}
  const alias=source
  alias.slots.push(slot(ref));alias.length++
  const entries=drainArrayCursor(source,{index:0,done:false},undefinedValue)
  const copy={id:2,length:entries.length,slots:entries.map(slot)}
  record.n=p.next
  source.slots[1]=slot(p.sourceWrite)
  const read=(array,index)=>array.slots[index].value
  const same=(a,b)=>a?.id===b?.id
  const child=read(copy,2)
  need(child.id===record.id)
  return [source.slots[0].present,copy.slots[0].present,read(copy,0)===undefinedValue,read(copy,1)===null,
    source.length,copy.length,same(child,read(copy,3)),same(child,ref),record.n,same(source,copy),read(source,1),read(copy,1)]
}

const liveFormat='portable-live-array-iterator/1'
const liveFrame='portable-live-array-iterator-frame/1'
const requestLabel=x=>typeof x==='string'&&/^[a-z][a-z0-9-]{0,15}$/.test(x)
const liveGrammar=parse(`export async function run(){
  const source=[0,,0],alias=source;
  const it=source.values();
  const first=it.next().value;
  const length=await pause('length');
  alias.length=length;
  alias.push(0);
  const a=it.next(),b=it.next(),c=it.next();
  alias.push(0);
  const later=it.next();
  return [first,a.value,a.done,b.value,b.done,c.value,c.done,later.value,later.done];
}`)

export function lowerLiveArrayIterator(source){
  need(typeof source==='string'&&source.length<=900)
  const file=parse(source),values=[]
  let label
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isNumericLiteral(want)){
      need(/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
      values.push(Number(got.text))
      return
    }
    if(ts.isStringLiteral(want)){need(requestLabel(got.text));label=got.text;return}
    if(ts.isIdentifier(want))need(want.text===got.text)
    const a=want.getChildren(liveGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(liveGrammar,file)
  const [first,last,pushed,later]=values
  return Object.freeze({format:liveFormat,first,last,pushed,later,label})
}

function livePlan(artifact){
  const [format,first,last,pushed,later,label]=fields(artifact,['format','first','last','pushed','later','label'])
  need(format===liveFormat&&[first,last,pushed,later].every(integer)&&requestLabel(label))
  return {format,first,last,pushed,later,label}
}

const present=value=>({present:true,value})
const undefinedValue=Object.freeze({kind:'undefined'})
function preLive(plan){
  const source={length:3,slots:[present(plan.first),{present:false},present(plan.last)]}
  const cursor={index:0,done:false}
  const first=advanceArrayCursor(source,cursor,undefinedValue).value
  return {source,cursor,frame:{format:liveFrame,plan:JSON.stringify(plan),first,index:cursor.index,done:cursor.done,
    request:{id:0,label:plan.label}}}
}

export function beginLiveArrayIterator(artifact){
  return preLive(livePlan(artifact)).frame
}

export function finishLiveArrayIterator(artifact,checkpoint,reply){
  const plan=livePlan(artifact),{source,cursor,frame}=preLive(plan)
  const [version,pin,first,index,done,request]=fields(checkpoint,['format','plan','first','index','done','request'])
  const [requestId,label]=fields(request,['id','label'])
  need(version===liveFrame&&pin===frame.plan&&first===frame.first&&index===frame.index&&done===false&&requestId===0&&label===plan.label)
  const [id,length]=fields(reply,['id','value'])
  need(id===0&&integer(length)&&length<=4)
  const alias=source
  if(length<alias.length)alias.slots.length=length
  else while(alias.slots.length<length)alias.slots.push({present:false})
  alias.length=length
  const push=value=>{alias.slots.push(present(value));alias.length++}
  push(plan.pushed)
  const output=[first]
  function next(){
    const record=advanceArrayCursor(source,cursor,undefinedValue)
    output.push(record.value,record.done)
  }
  next();next();next()
  push(plan.later)
  next()
  return output
}
