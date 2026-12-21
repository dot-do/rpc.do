import ts from 'typescript'
import {types} from 'node:util'

const format='portable-string-iterator/1'
const need=ok=>{if(!ok)throw Error('Outside the portable String iterator profile')}
function parse(source){
  const file=ts.createSourceFile('string-iterator.mjs',source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)
  need(!file.parseDiagnostics.length)
  return file
}
const grammar=parse(`export function run(){
  const s='abc';
  const parts=[...s];
  return [s.length,s[1].charCodeAt(0),parts.length,parts.map(x=>[x.length,x.codePointAt(0)]),s[2].charCodeAt(0)];
}`)

export function lowerStringIterator(source){
  need(typeof source==='string'&&source.length<=750)
  const file=parse(source)
  let units
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isStringLiteral(want)){
      need(got.text.length>=3&&got.text.length<=24)
      units=Array.from({length:got.text.length},(_,i)=>got.text.charCodeAt(i))
      return
    }
    if(ts.isIdentifier(want)||ts.isNumericLiteral(want))need(want.text===got.text)
    const a=want.getChildren(grammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(grammar,file)
  return {format,units}
}
function fields(value,keys){
  need(value&&typeof value==='object'&&!types.isProxy(value))
  const desc=Object.getOwnPropertyDescriptors(value)
  need(Reflect.ownKeys(desc).length===keys.length&&keys.every(k=>desc[k]&&Object.hasOwn(desc[k],'value')))
  return keys.map(k=>desc[k].value)
}

export function runStringIterator(artifact){
  need(artifact&&typeof artifact==='object'&&!types.isProxy(artifact)&&
    [Object.prototype,null].includes(Object.getPrototypeOf(artifact)))
  const [version,data]=fields(artifact,['format','units'])
  need(version===format&&Array.isArray(data)&&!types.isProxy(data)&&data.length>=3&&data.length<=24)
  const units=fields(data,['length',...Array.from({length:data.length},(_,i)=>String(i))]).slice(1)
  need(units.every(u=>Number.isInteger(u)&&u>=0&&u<=0xffff&&!Object.is(u,-0)))
  const parts=[]
  for(let i=0;i<units.length;){
    const a=units[i++],b=units[i]
    if(a>=0xd800&&a<=0xdbff&&b>=0xdc00&&b<=0xdfff){
      i++
      parts.push([2,(a-0xd800)*1024+(b-0xdc00)+0x10000])
    }else parts.push([1,a])
  }
  return [units.length,units[1],parts.length,parts,units[2]]
}
