import ts from 'typescript'
import {types} from 'node:util'
import {scalarIdentity} from './portable-scalar-identity.mjs'

const format='portable-map/1'
const objectFormat='portable-map/2'
const need=ok=>{if(!ok)throw Error('Outside the portable Map profile')}
const name=n=>n&&ts.isIdentifier(n)?n.text:undefined
const int=x=>Number.isSafeInteger(x)&&x>=0&&x<=999&&!Object.is(x,-0)
const text=x=>typeof x==='string'&&x.length<=80
const member=(n,object,key)=>n&&ts.isPropertyAccessExpression(n)&&!n.questionDotToken&&
  name(n.expression)===object&&(key===undefined||name(n.name)===key)
const call=(n,count)=>n&&ts.isCallExpression(n)&&!n.questionDotToken&&!n.typeArguments&&n.arguments.length===count

export function lowerMap(source){
  need(typeof source==='string'&&source.length<=1000)
  const file=ts.createSourceFile('map.mjs',source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)
  const [fn]=file.statements
  need(!file.parseDiagnostics.length&&file.statements.length===1&&ts.isFunctionDeclaration(fn)&&name(fn.name)==='run'&&
    !fn.type&&!fn.typeParameters&&!fn.asteriskToken&&!fn.parameters.length&&fn.modifiers?.length===1&&
    fn.modifiers[0].kind===ts.SyntaxKind.ExportKeyword&&fn.body?.statements.length>=2&&fn.body.statements.length<=14)
  const [decl,...tail]=fn.body.statements
  const ret=tail.pop()
  need(ts.isVariableStatement(decl)&&!decl.modifiers&&(decl.declarationList.flags&ts.NodeFlags.BlockScoped)===ts.NodeFlags.Const&&
    decl.declarationList.declarations.length===1)
  const [d]=decl.declarationList.declarations
  const id=name(d.name),init=d.initializer
  need(id&&!['Map','NaN','Array'].includes(id)&&!d.type&&!d.exclamationToken&&init&&ts.isNewExpression(init)&&
    name(init.expression)==='Map'&&!init.typeArguments&&init.arguments?.length===0)
  function scalar(n){
    const spelling=n.getText(file)
    if(spelling==='NaN'||spelling==='-0')return ['number',spelling]
    if(ts.isNumericLiteral(n)&&/^(0|[1-9][0-9]{0,2})$/.test(spelling))return ['number',Number(spelling)]
    need(ts.isStringLiteral(n)&&text(n.text))
    return ['string',n.text]
  }
  const objects=[],names=new Map()
  if(tail[0]&&ts.isVariableStatement(tail[0])){
    const block=tail.shift()
    need(!block.modifiers&&(block.declarationList.flags&ts.NodeFlags.BlockScoped)===ts.NodeFlags.Const)
    for(const binding of block.declarationList.declarations){
      const n=name(binding.name),initial=binding.initializer
      need(n&&n!==id&&!['Map','Array','NaN'].includes(n)&&!names.has(n)&&
        !binding.type&&!binding.exclamationToken&&initial&&objects.length<4)
      let row
      if(ts.isObjectLiteralExpression(initial)){
        need(initial.properties.length===1)
        const [prop]=initial.properties
        need(ts.isPropertyAssignment(prop)&&name(prop.name)==='n')
        row=['new',scalar(prop.initializer)]
      }else{
        const previous=names.get(name(initial))
        need(previous!==undefined)
        row=['alias',previous]
      }
      names.set(n,objects.length)
      objects.push(row)
    }
  }
  const keyOperand=n=>{
    const ref=names.get(name(n))
    return ref===undefined?scalar(n):['ref',ref]
  }
  const writes=tail.map(stmt=>{
    need(ts.isExpressionStatement(stmt))
    const e=stmt.expression
    need(ts.isCallExpression(e)&&member(e.expression,id))
    const op=name(e.expression.name)
    need(op==='set'?call(e,2):op==='delete'&&call(e,1))
    return [op,keyOperand(e.arguments[0]),...(op==='set'?[scalar(e.arguments[1])]:[])]
  })
  need(ts.isReturnStatement(ret)&&ret.expression&&ts.isArrayLiteralExpression(ret.expression)&&
    ret.expression.elements.length>=1&&ret.expression.elements.length<=12)
  const reads=ret.expression.elements.map(e=>{
    if(member(e,id,'size'))return ['size']
    if(call(e,1)&&member(e.expression,'Array','from')){
      const [k]=e.arguments
      need(call(k,0)&&member(k.expression,id,'keys'))
      return ['keys']
    }
    need(call(e,1)&&member(e.expression,id)&&['get','has'].includes(name(e.expression.name)))
    return [name(e.expression.name),keyOperand(e.arguments[0])]
  })
  return objects.length?{format:objectFormat,objects,writes,reads}:{format,writes,reads}
}

function fields(value,keys){
  need(value&&typeof value==='object'&&!types.isProxy(value))
  const desc=Object.getOwnPropertyDescriptors(value)
  need(Reflect.ownKeys(desc).length===keys.length&&keys.every(k=>desc[k]&&Object.hasOwn(desc[k],'value')))
  return keys.map(k=>desc[k].value)
}
function array(value,min,max){
  need(Array.isArray(value)&&!types.isProxy(value)&&value.length>=min&&value.length<=max)
  return fields(value,['length',...Array.from({length:value.length},(_,i)=>String(i))]).slice(1)
}
function decode(row){
  const [kind,value]=array(row,2,2)
  if(kind==='string'){need(text(value));return value}
  need(kind==='number'&&(int(value)||value==='NaN'||value==='-0'))
  return value==='NaN'?NaN:value==='-0'?-0:value
}
const encode=value=>value===undefined?{kind:'undefined'}:Number.isNaN(value)?{kind:'nan'}:
  Object.is(value,-0)?{kind:'negative-zero'}:value
function orderedTable(){
  const entries=[]
  const find=key=>entries.find(row=>row.active&&scalarIdentity('zero',row.key,key))
  return {
    entries,find,
    remove(key){const found=find(key);if(found)found.active=false},
    set(key,value){
      const found=find(key)
      if(found)found.value=value
      else entries.push({key:key===0?0:key,value,active:true})
    },
    next(cursor){
      while(cursor<entries.length){
        const row=entries[cursor++]
        if(row.active)return {cursor,done:false,value:row.key}
      }
      return {cursor,done:true}
    },
  }
}

export function runMap(artifact){
  need(artifact&&typeof artifact==='object'&&!types.isProxy(artifact)&&
    [Object.prototype,null].includes(Object.getPrototypeOf(artifact)))
  const extended=Object.hasOwn(artifact,'objects')
  const [version,rawWrites,rawReads,objects]=fields(artifact,extended?['format','writes','reads','objects']:['format','writes','reads'])
  need(version===(extended?objectFormat:format))
  const bindings=[]
  let nextObject=0
  if(extended)for(const row of array(objects,1,4)){
    const [op,value]=array(row,2,2)
    if(op==='new')bindings.push({id:nextObject++,n:decode(value)})
    else{
      need(op==='alias'&&int(value)&&value<bindings.length)
      bindings.push(bindings[value])
    }
  }
  const keyOf=row=>{
    const [op,ref]=array(row,2,2)
    if(op!=='ref')return decode(row)
    need(int(ref)&&ref<bindings.length)
    return bindings[ref]
  }
  const writes=array(rawWrites,0,12).map(row=>{
    const args=array(row,2,3),[op,key,value]=args
    need(op==='set'?args.length===3:op==='delete'&&args.length===2)
    return [op,keyOf(key),...(op==='set'?[decode(value)]:[])]
  })
  const reads=array(rawReads,1,12).map(row=>{
    const args=array(row,1,2),[op,key]=args
    if(op==='size'||op==='keys'){need(args.length===1);return args}
    need(args.length===2&&(op==='get'||op==='has'))
    return [op,keyOf(key)]
  })
  const table=orderedTable()
  for(const [op,key,value] of writes){
    if(op==='delete')table.remove(key)
    else table.set(key,value)
  }
  const live=table.entries.filter(row=>row.active)
  return reads.map(([op,key])=>{
    if(op==='size')return live.length
    if(op==='keys')return live.map(({key:k})=>typeof k==='object'?{kind:'object-key',id:k.id}:encode(k))
    const found=table.find(key)
    return op==='has'?found!==undefined:encode(found?.value)
  })
}

const iteratorFormat='portable-map-iterator/1'
const iteratorFrame='portable-map-iterator-frame/1'
const label=x=>typeof x==='string'&&/^[a-z][a-z0-9-]{0,15}$/.test(x)
function parse(source){
  const file=ts.createSourceFile('map-iterator.mjs',source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)
  need(!file.parseDiagnostics.length)
  return file
}
const iteratorGrammar=parse(`export async function run(){
  const m=new Map();
  m.set('a',0);m.set('b',0);m.set('c',0);
  const it=m.keys();
  const first=it.next().value;
  const key=await pause('append');
  m.delete('b');
  m.set('b',0);
  m.set(key,0);
  return [first,it.next().value,it.next().value,it.next().value,it.next().done];
}`)

export function lowerMapIterator(source){
  need(typeof source==='string'&&source.length<=800)
  const file=parse(source),strings=[],values=[]
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isStringLiteral(want)){strings.push(got.text);return}
    if(ts.isNumericLiteral(want)){
      need(/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
      values.push(Number(got.text))
      return
    }
    if(ts.isIdentifier(want))need(want.text===got.text)
    const a=want.getChildren(iteratorGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(iteratorGrammar,file)
  const [a,b,c,request,removed,reinserted]=strings
  need(removed===b&&reinserted===b)
  return admitIterator({format:iteratorFormat,keys:[a,b,c],values,label:request})
}

function admitIterator(artifact){
  need(artifact&&typeof artifact==='object'&&!types.isProxy(artifact)&&
    [Object.prototype,null].includes(Object.getPrototypeOf(artifact)))
  const [format,rawKeys,rawValues,request]=fields(artifact,['format','keys','values','label'])
  const keys=array(rawKeys,3,3),values=array(rawValues,5,5)
  need(format===iteratorFormat&&keys.every(text)&&new Set(keys).size===3&&values.every(int)&&label(request))
  return {format,keys,values,label:request}
}
function preIterator(plan){
  const table=orderedTable()
  for(let i=0;i<3;i++)table.set(plan.keys[i],plan.values[i])
  const first=table.next(0)
  return {table,frame:{format:iteratorFrame,plan:JSON.stringify(plan),request:{id:0,label:plan.label},first:first.value,cursor:first.cursor,
    entries:table.entries.map(row=>({...row}))}}
}

export function beginMapIterator(artifact){
  return preIterator(admitIterator(artifact)).frame
}

export function finishMapIterator(artifact,checkpoint,reply){
  const plan=admitIterator(artifact),{table,frame}=preIterator(plan)
  const [version,pin,request,first,cursor,entries]=fields(checkpoint,['format','plan','request','first','cursor','entries'])
  const [requestId,requestLabel]=fields(request,['id','label'])
  need(version===frame.format&&pin===frame.plan&&first===frame.first&&cursor===frame.cursor&&requestId===0&&requestLabel===plan.label)
  array(entries,3,3).forEach((row,i)=>{
    const [key,value,active]=fields(row,['key','value','active'])
    need(key===plan.keys[i]&&value===plan.values[i]&&active===true)
  })
  const [id,key]=fields(reply,['id','value'])
  need(id===0&&int(key))
  table.remove(plan.keys[1])
  table.set(plan.keys[1],plan.values[3])
  table.set(key,plan.values[4])
  const result=[first]
  let pc=cursor
  for(let i=0;i<3;i++){
    const next=table.next(pc)
    result.push(encode(next.value));pc=next.cursor
  }
  return [...result,table.next(pc).done]
}
