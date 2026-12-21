import ts from 'typescript'
import {types} from 'node:util'
import {drainArrayCursor} from './portable-array-cursor.mjs'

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

function admit(plan){
  need(plan&&typeof plan==='object'&&!types.isProxy(plan)&&[Object.prototype,null].includes(Object.getPrototypeOf(plan)))
  const d=Object.getOwnPropertyDescriptors(plan),keys=['format','initial','next','sourceWrite']
  need(Reflect.ownKeys(d).length===keys.length&&keys.every(k=>d[k]&&Object.hasOwn(d[k],'value')))
  const [version,initial,next,sourceWrite]=keys.map(k=>d[k].value)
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
