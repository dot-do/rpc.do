import ts from 'typescript'
import {types} from 'node:util'

const format='portable-byte-view/1'
const need=ok=>{if(!ok)throw Error('Outside the portable byte-view profile')}
const int=x=>Number.isSafeInteger(x)&&!Object.is(x,-0)
const index=x=>int(x)&&x>=0&&x<=64
const number=x=>int(x)&&Math.abs(x)<=9999
function parse(source){
  const file=ts.createSourceFile('byte-view.mjs',source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)
  need(!file.parseDiagnostics.length)
  return file
}
const grammar=parse(`export function run(){
  const buffer=new ArrayBuffer(0), whole=new Uint8Array(buffer), sub=new Uint8Array(buffer,0,0);
  whole[0]=0;
  sub[0]=0;
  sub[0]=0;
  return [whole[0],whole[0],whole[0],sub[0],sub[0],sub[0],sub.byteOffset,sub.length];
}`)
export function lowerByteView(source){
  need(typeof source==='string'&&source.length<=700)
  const file=parse(source),numbers=[]
  function compare(want,got){
    if(ts.isNumericLiteral(want)){
      const spelling=got.getText(file)
      need(/^-?(0|[1-9][0-9]{0,3})$/.test(spelling)&&spelling!=='-0')
      numbers.push(Number(spelling))
      return
    }
    need(want.kind===got.kind)
    if(ts.isIdentifier(want))need(want.text===got.text)
    const a=want.getChildren(grammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(grammar,file)
  const [length,offset,size,i0,v0,i1,v1,i2,v2,...reads]=numbers
  return admit({format,length,offset,size,writes:[[i0,v0],[i1,v1],[i2,v2]],reads})
}

function fields(value,keys){
  need(value&&typeof value==='object'&&!types.isProxy(value))
  const d=Object.getOwnPropertyDescriptors(value)
  need(Reflect.ownKeys(d).length===keys.length&&keys.every(k=>d[k]&&Object.hasOwn(d[k],'value')))
  return keys.map(k=>d[k].value)
}
function array(value,count){
  need(Array.isArray(value)&&!types.isProxy(value)&&value.length===count)
  return fields(value,['length',...Array.from({length:count},(_,i)=>String(i))]).slice(1)
}
function admit(artifact){
  need(artifact&&typeof artifact==='object'&&!types.isProxy(artifact)&&
    [Object.prototype,null].includes(Object.getPrototypeOf(artifact)))
  const [version,length,offset,size,writes,reads]=fields(artifact,['format','length','offset','size','writes','reads'])
  need(version===format&&[length,offset,size].every(index)&&length<=32&&offset+size<=length)
  const typedWrites=array(writes,3).map(row=>{
    const [k,v]=array(row,2)
    need(index(k)&&number(v))
    return [k,v]
  })
  const typedReads=array(reads,6)
  need(typedReads.every(index))
  return {format,length,offset,size,writes:typedWrites,reads:typedReads}
}

export function runByteView(artifact){
  const plan=admit(artifact)
  const bytes=Array(plan.length).fill(0)
  const views=[{offset:0,length:plan.length},{offset:plan.offset,length:plan.size}]
  function put(view,key,value){
    if(key<view.length)bytes[view.offset+key]=((value%256)+256)%256
  }
  function get(view,key){
    return key<view.length?bytes[view.offset+key]:{kind:'undefined'}
  }
  plan.writes.forEach(([key,value],i)=>put(views[i===0?0:1],key,value))
  const result=plan.reads.map((key,i)=>get(views[i<3?0:1],key))
  return {bytes,result:[...result,views[1].offset,views[1].length]}
}
