import ts from 'typescript'
import {isDeepStrictEqual,types} from 'node:util'
import {scalarIdentity} from './portable-scalar-identity.mjs'
import {drainArrayCursor} from './portable-array-cursor.mjs'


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

const propertyKeyFormat='portable-own-property-key/1'
const compoundKeyFormat='portable-own-property-key/2'
const propertyKeyFrame='portable-own-property-key-frame/1'
const propertyKeyGrammar=parse(`export async function run(fail){
  const key={[Symbol.toPrimitive](hint){observe(hint);if(fail)throw 0;return 'p';}};
  const target={v:0,get p(){observe('get');return this.v;}};
  try{return target[key]+await pause('rhs');}catch(error){return error;}
}`)

const compoundKeyGrammar=parse(`export async function run(fail){
  const key={[Symbol.toPrimitive](hint){observe(hint);if(fail)throw 0;return 'p';}};
  const target={v:0,get p(){observe('get');return this.v;},set p(n){observe('set');this.v=n;}};
  try{target[key]+=await pause('rhs');return target.v;}catch(error){return error;}
}`)

export function lowerPropertyKey(source){
  need(typeof source==='string'&&source.length<=600)
  const file=parse(source),numbers=[]
  const target=file.statements[0]?.body?.statements[1]?.declarationList?.declarations[0]?.initializer
  const compound=target&&ts.isObjectLiteralExpression(target)&&target.properties.length===3
  const expected=compound?compoundKeyGrammar:propertyKeyGrammar
  let requestLabel
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isNumericLiteral(want)){
      need(/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
      numbers.push(Number(got.text))
      return
    }
    if(ts.isStringLiteral(want)){
      if(want.text==='rhs'){need(label(got.text));requestLabel=got.text}
      else need(want.text===got.text)
      return
    }
    if(ts.isIdentifier(want))need(want.text===got.text)
    const a=want.getChildren(expected),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(expected,file)
  return Object.freeze({format:compound?compoundKeyFormat:propertyKeyFormat,
    reason:numbers[0],initial:numbers[1],label:requestLabel})
}

function admitPropertyKey(artifact){
  const p=copy(artifact)
  need(exact(p,'format,initial,label,reason')&&[propertyKeyFormat,compoundKeyFormat].includes(p.format)&&
    [p.initial,p.reason].every(v=>integer(v)&&v>=0&&v<=999)&&label(p.label))
  return p
}

export function beginPropertyKey(artifact,fail){
  const plan=admitPropertyKey(artifact)
  need(typeof fail==='boolean')
  const trace=[]
  const receiver={id:0,v:plan.initial}
  const toPropertyKey=()=>{
    trace.push('string')
    return fail?{kind:'throw',value:plan.reason}:{kind:'normal',value:'p'}
  }
  const read=(key,object)=>{
    need(key==='p')
    trace.push('get')
    return object.v
  }
  const converted=toPropertyKey()
  const compound=plan.format===compoundKeyFormat
  const base={format:propertyKeyFrame,plan,trace,...(compound?{heap:[receiver]}:{})}
  if(converted.kind==='throw')return {...base,request:null,result:converted.value}
  const reference={receiver:receiver.id,key:converted.value}
  const prior=read(reference.key,receiver)
  trace.push('rhs')
  return {...base,prior,...(compound?{reference}:{}),request:{id:0,label:plan.label},result:null}
}

export function finishPropertyKey(artifact,checkpoint,delivery){
  const expected=beginPropertyKey(artifact,false)
  need(isDeepStrictEqual(copy(checkpoint),expected))
  const event=copy(delivery)
  need(event?.id===0)
  let result
  const compound=expected.plan.format===compoundKeyFormat
  if(exact(event,'id,reject')){
    need(integer(event.reject));result=event.reject
  }else{
    need(exact(event,'id,value')&&integer(event.value));result=expected.prior+event.value
    if(compound){
      // ECMA-262 17.0: GetValue stores the converted property key in this
      // reference; compound PutValue uses it again, not the raw key object.
      const {receiver,key}=expected.reference
      need(key==='p'&&expected.heap[receiver]?.id===receiver)
      expected.trace.push('set')
      expected.heap[receiver].v=result
    }
  }
  return {format:propertyKeyFrame,plan:expected.plan,trace:expected.trace,
    ...(compound?{heap:expected.heap}:{}),request:null,result}
}

const descriptorFormat='portable-own-descriptor/1'
const descriptorGrammar=parse(`export function run(){
  const o={get q(){observe('called');return 0;}};
  Object.defineProperty(o,'p',{value:0,writable:false,configurable:false,enumerable:false});
  let write=false,drop=false;
  try{o.p=0;}catch(error){write=error instanceof TypeError;}
  const d=Object.getOwnPropertyDescriptor(o,'p'),q=Object.getOwnPropertyDescriptor(o,'q');
  const count=Object.keys(o).length;
  try{delete o.p;}catch(error){drop=error instanceof TypeError;}
  return [write,drop,count,d.value,d.writable,d.configurable,d.enumerable,typeof q.get,Object.hasOwn(o,'p')];
}`)

const attributes=['writable','configurable','enumerable']
export function lowerDescriptor(source){
  need(typeof source==='string'&&source.length<=900)
  const file=parse(source),numbers=[],flags=[]
  function compare(want,got){
    if(want.kind===ts.SyntaxKind.FalseKeyword&&ts.isPropertyAssignment(want.parent)&&
        attributes.includes(want.parent.name.getText(descriptorGrammar))){
      need([ts.SyntaxKind.TrueKeyword,ts.SyntaxKind.FalseKeyword].includes(got.kind))
      flags.push(got.kind===ts.SyntaxKind.TrueKeyword)
      return
    }
    need(want.kind===got.kind)
    if(ts.isNumericLiteral(want)){
      need(/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
      numbers.push(Number(got.text))
      return
    }
    if(ts.isIdentifier(want)||ts.isStringLiteral(want))need(want.text===got.text)
    const a=want.getChildren(descriptorGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(descriptorGrammar,file)
  const [writable,configurable,enumerable]=flags
  const [getterValue,initial,next]=numbers
  return Object.freeze({format:descriptorFormat,getterValue,initial,next,writable,configurable,enumerable})
}

const strictTypeError=Object.freeze({kind:'throw',name:'TypeError'})
const normalCompletion=Object.freeze({kind:'normal'})
const caughtTypeError=completion=>completion.kind==='throw'&&completion.name==='TypeError'
function writeOwn(object,key,value){
  const descriptor=object.own.get(key)
  if(!descriptor){
    if(!object.extensible)return strictTypeError
    object.own.set(key,{kind:'data',value,writable:true,configurable:true,enumerable:true})
  }else{
    if(descriptor.kind==='accessor')return descriptor.setter?
      {kind:'invoke',recipe:descriptor.setter,receiver:object.id,arg:value}:strictTypeError
    need(descriptor.kind==='data')
    if(!descriptor.writable)return strictTypeError
    descriptor.value=value
  }
  return normalCompletion
}
function deleteOwn(object,key){
  const descriptor=object.own.get(key)
  if(descriptor&&!descriptor.configurable)return strictTypeError
  object.own.delete(key)
  return normalCompletion
}

function knownDescriptor(start,key){
  let current=start
  for(let depth=0;current;depth++,current=current.parent){
    need(depth<=2)
    if(current.own.has(key))return current.own.get(key)
  }
}

// Internal reducer consumes data operands already admitted by the source
// profile. No JS builtin or caller-provided property behavior is invoked.
function ownTransition(object,operands){
  const [op,key,value]=operands
  const {own}=object
  if(op==='define'){
    need(!own.has(key)&&object.extensible)
    own.set(key,{...value})
    return normalCompletion
  }
  if(op==='redefine'){
    const d=own.get(key)
    need(d?.kind==='data'&&!d.configurable)
    if(!d.writable&&(value.writable===true||
      Object.hasOwn(value,'value')&&!scalarIdentity('same',value.value,d.value)))return false
    own.set(key,{...d,...value})
    return true
  }
  if(op==='create-data'){
    const existing=own.get(key)
    need(existing?existing.configurable:object.extensible)
    own.set(key,{kind:'data',value,writable:true,configurable:true,enumerable:true})
    return normalCompletion
  }
  if(op==='write')return writeOwn(object,key,value)
  if(op==='inherited-set'||op==='reflect-set'){
    const receiver=op==='reflect-set'?operands[3]:object
    const inherited=knownDescriptor(object,key)
    if(inherited?.kind==='accessor')return inherited.setter?
      {kind:'invoke',recipe:inherited.setter,receiver:receiver.id,arg:value}:strictTypeError
    if(inherited&&!inherited.writable)return strictTypeError
    if(receiver.own.get(key)?.kind==='accessor')return strictTypeError
    return writeOwn(receiver,key,value)
  }
  if(op==='inherited-data'||op==='inherited-get'){
    const found=knownDescriptor(object,key)
    if(op==='inherited-data'){need(!found||found.kind==='data');return found?.value}
    if(found?.kind==='accessor'&&found.getter)return {kind:'invoke',recipe:found.getter,receiver:value??object.id}
    return {kind:'normal',value:found?.value}
  }
  if(op==='read'){
    const d=own.get(key)
    if(d?.kind==='accessor'&&d.getter)return {kind:'invoke',recipe:d.getter,receiver:object.id}
    return {kind:'normal',value:d?.value}
  }
  if(op==='delete')return deleteOwn(object,key)
  if(op==='prototype-is')return object.parent===key
  if(op==='prototype-set'){
    if(object.parent===key)return true
    if(!object.extensible)return false
    let depth=0
    for(let current=key;current;current=current.parent){
      if(current===object)return false
      need(++depth<=2)
    }
    object.parent=key
    return true
  }
  if(op==='inspect')return own.has(key)?{...own.get(key)}:null
  if(op==='has')return own.has(key)
  if(op==='keys'||op==='names'||op==='ownKeys'){
    const indices=[],strings=[],symbols=[]
    for(const [name,d] of own){
      if(op==='keys'&&!d.enumerable)continue
      if(typeof name!=='string'){
        if(op==='ownKeys')symbols.push(name)
      }else if(/^(0|[1-9][0-9]{0,9})$/.test(name)&&Number(name)<4294967295)indices.push(name)
      else strings.push(name)
    }
    indices.sort((a,b)=>Number(a)-Number(b))
    return [...indices,...strings,...symbols]
  }
  if(op==='status'){
    const sealed=!object.extensible&&[...own.values()].every(d=>!d.configurable)
    return [object.extensible,sealed,sealed&&[...own.values()].every(d=>d.kind!=='data'||!d.writable)]
  }
  need(op==='integrity'&&integrityModes.includes(key))
  object.extensible=false
  for(const descriptor of own.values()){
    if(key!=='preventExtensions')descriptor.configurable=false
    if(key==='freeze'&&descriptor.kind==='data')descriptor.writable=false
  }
  return normalCompletion
}
const ownState=(id=0,parent=null)=>({id,parent,extensible:true,own:new Map()})
const ownMachine=(object=ownState())=>(...op)=>ownTransition(object,op)

export function runDescriptor(artifact){
  const p=copy(artifact)
  need(exact(p,'configurable,enumerable,format,getterValue,initial,next,writable')&&p.format===descriptorFormat&&
    attributes.every(k=>typeof p[k]==='boolean')&&[p.getterValue,p.initial,p.next].every(v=>integer(v)&&v>=0&&v<=999))
  const trace=[]
  const step=ownMachine()
  step('define','q',{kind:'accessor',getter:{kind:'function',body:['observe','called',p.getterValue]},
    configurable:true,enumerable:true})
  step('define','p',{kind:'data',value:p.initial,writable:p.writable,configurable:p.configurable,enumerable:p.enumerable})
  const failedWrite=caughtTypeError(step('write','p',p.next))
  const d=step('inspect','p'),q=step('inspect','q')
  const count=step('keys').length
  const failedDrop=caughtTypeError(step('delete','p'))
  return {result:[failedWrite,failedDrop,count,d.value,d.writable,d.configurable,d.enumerable,q.getter.kind,step('has','p')],trace}
}

const integrityFormat='portable-own-integrity/1'
const composedIntegrityFormat='portable-own-integrity/2'
const integrityModes=['preventExtensions','seal','freeze']
const integritySource=`export function run(){
  const o={p:0};
  Object.preventExtensions(o);
  let write=false,add=false,drop=false;
  try{o.p=0;}catch(error){write=error instanceof TypeError;}
  try{o.q=0;}catch(error){add=error instanceof TypeError;}
  const status=[Object.isExtensible(o),Object.isSealed(o),Object.isFrozen(o)];
  const value=o.p;
  try{delete o.p;}catch(error){drop=error instanceof TypeError;}
  return [write,add,drop,status,value,Object.keys(o),Object.hasOwn(o,'q')];
}`
const integrityGrammar=parse(integritySource)
const composedIntegrityGrammar=parse(integritySource.replace('const o={p:0};',
  "const o={}; Object.defineProperty(o,'p',{value:0,writable:false,configurable:false,enumerable:false});"))

export function lowerIntegrity(source){
  need(typeof source==='string'&&source.length<=900)
  const file=parse(source),numbers=[],flags=[]
  const composed=file.statements[0]?.body?.statements.length===integrityGrammar.statements[0].body.statements.length+1
  const grammar=composed?composedIntegrityGrammar:integrityGrammar
  let mode
  function compare(want,got){
    if(want.kind===ts.SyntaxKind.FalseKeyword&&ts.isPropertyAssignment(want.parent)&&attributes.includes(want.parent.name.getText(grammar))){
      need([ts.SyntaxKind.TrueKeyword,ts.SyntaxKind.FalseKeyword].includes(got.kind))
      flags.push(got.kind===ts.SyntaxKind.TrueKeyword)
      return
    }
    need(want.kind===got.kind)
    if(ts.isNumericLiteral(want)){
      need(/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
      numbers.push(Number(got.text))
      return
    }
    if(ts.isIdentifier(want)&&want.text==='preventExtensions'){
      need(integrityModes.includes(got.text))
      mode=got.text
      return
    }
    if(ts.isIdentifier(want)||ts.isStringLiteral(want))need(want.text===got.text)
    const a=want.getChildren(grammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(grammar,file)
  const [initial,update,newValue]=numbers
  const [writable,configurable,enumerable]=flags
  return Object.freeze({format:composed?composedIntegrityFormat:integrityFormat,mode,initial,update,newValue,
    ...(composed?{writable,configurable,enumerable}:{})})
}

export function runIntegrity(artifact){
  const p=copy(artifact)
  const composed=p?.format===composedIntegrityFormat
  need((composed?exact(p,'configurable,enumerable,format,initial,mode,newValue,update,writable')&&
    attributes.every(k=>typeof p[k]==='boolean'):exact(p,'format,initial,mode,newValue,update')&&p.format===integrityFormat)&&
    integrityModes.includes(p.mode)&&[p.initial,p.update,p.newValue].every(v=>integer(v)&&v>=0&&v<=999))
  const step=ownMachine()
  const flags=composed?Object.fromEntries(attributes.map(k=>[k,p[k]])):
    {writable:true,configurable:true,enumerable:true}
  step('define','p',{kind:'data',value:p.initial,...flags})
  step('integrity',p.mode)
  const failedWrite=caughtTypeError(step('write','p',p.update))
  const failedAdd=caughtTypeError(step('write','q',p.newValue))
  const status=step('status'),value=step('inspect','p').value
  const failedDrop=caughtTypeError(step('delete','p'))
  return [failedWrite,failedAdd,failedDrop,status,value,step('keys'),step('has','q')]
}

const frozenAccessorFormat='portable-frozen-accessor/1'
const frozenAwaitAccessorFormat='portable-frozen-accessor/2'
const frozenFrame='portable-frozen-accessor-frame/1'
const frozenAccessorSource=`export function run(){
  let captured=0;
  const o={p:0,get q(){return captured;},set q(n){captured=n+this.p;}};
  Object.freeze(o);
  let blocked=false;
  try{o.p=0;}catch(error){blocked=error instanceof TypeError;}
  o.q=0;
  const d=Object.getOwnPropertyDescriptor(o,'q');
  return [blocked,o.p,o.q,d.configurable,typeof d.set,Object.isFrozen(o)];
}`
const frozenAccessorGrammar=parse(frozenAccessorSource)
const frozenAwaitAccessorGrammar=parse(frozenAccessorSource.replace('function run()','async function run(fail)')
  .replace('  o.q=0;',`  const key={[Symbol.toPrimitive](hint){observe(hint);if(fail)throw 0;return 'q';}};
  let errorCode=0;
  try{o[key]+=await pause('rhs');}catch(error){errorCode=error;}`)
  .replace('Object.isFrozen(o)]','Object.isFrozen(o),errorCode]'))

export function lowerFrozenAccessor(source){
  need(typeof source==='string'&&source.length<=900)
  const file=parse(source),numbers=[]
  const awaited=file.statements[0]?.modifiers?.some(m=>m.kind===ts.SyntaxKind.AsyncKeyword)
  const grammar=awaited?frozenAwaitAccessorGrammar:frozenAccessorGrammar
  let requestLabel
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isNumericLiteral(want)){
      need(/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
      numbers.push(Number(got.text))
      return
    }
    if(ts.isIdentifier(want))need(want.text===got.text)
    if(ts.isStringLiteral(want)){
      if(want.text==='rhs'){need(label(got.text));requestLabel=got.text}
      else need(want.text===got.text)
    }
    const a=want.getChildren(grammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(grammar,file)
  const [captured,ordinary,attempt,fourth,fifth]=numbers
  return Object.freeze({format:awaited?frozenAwaitAccessorFormat:frozenAccessorFormat,captured,ordinary,attempt,
    ...(awaited?{reason:fourth,initialError:fifth,label:requestLabel}:{next:fourth})})
}

function admitFrozenAccessor(artifact,awaited){
  const p=copy(artifact)
  const bounded=v=>integer(v)&&v>=0&&v<=999
  need((awaited?exact(p,'attempt,captured,format,initialError,label,ordinary,reason')&&p.format===frozenAwaitAccessorFormat&&
    bounded(p.reason)&&bounded(p.initialError)&&label(p.label):
    exact(p,'attempt,captured,format,next,ordinary')&&p.format===frozenAccessorFormat&&bounded(p.next))&&
    [p.captured,p.ordinary,p.attempt].every(bounded))
  return p
}

function frozenAccessorMachine(p,trace){
  const step=ownMachine(),cells=[p.captured]
  const get={kind:'function',op:'read-cell',cell:0}
  const set={kind:'function',op:'set-cell-with-own-data',cell:0,key:'p'}
  step('define','p',{kind:'data',value:p.ordinary,writable:true,configurable:true,enumerable:true})
  step('define','q',{kind:'accessor',getter:get,setter:set,configurable:true,enumerable:true})
  step('integrity','freeze')
  function invoke(effect){
    need(effect.kind==='invoke'&&effect.receiver===0)
    const {op,cell,key}=effect.recipe
    if(op==='read-cell'){trace.push('get');return cells[cell]}
    need(op==='set-cell-with-own-data')
    const prior=step('read',key)
    need(prior.kind==='normal'&&typeof prior.value==='number')
    trace.push('set')
    cells[cell]=effect.arg+prior.value
  }
  const blocked=caughtTypeError(step('write','p',p.attempt))
  return {
    read:({receiver,key})=>{need(receiver===0&&key==='q');return invoke(step('read',key))},
    write:({receiver,key},next)=>{need(receiver===0&&key==='q');invoke(step('write',key,next))},
    result(){
      const d=step('inspect','q')
      return [blocked,step('read','p').value,invoke(step('read','q')),d.configurable,d.setter.kind,step('status')[2]]
    },
  }
}

export function runFrozenAccessor(artifact){
  const p=admitFrozenAccessor(artifact,false),machine=frozenAccessorMachine(p,[])
  machine.write({receiver:0,key:'q'},p.next)
  return machine.result()
}

function frozenPre(p,fail){
  need(typeof fail==='boolean')
  const trace=[],machine=frozenAccessorMachine(p,trace)
  const base={format:frozenFrame,plan:p,trace}
  trace.push('string')
  if(fail)return {machine,state:{...base,request:null,result:[...machine.result(),p.reason]}}
  const reference={receiver:0,key:'q'}
  const prior=machine.read(reference)
  trace.push('rhs')
  return {machine,state:{...base,reference,prior,captured:p.captured,request:{id:0,label:p.label},result:null}}
}

export function beginFrozenAccessor(artifact,fail){
  return frozenPre(admitFrozenAccessor(artifact,true),fail).state
}

export function finishFrozenAccessor(artifact,checkpoint,delivery){
  const p=admitFrozenAccessor(artifact,true)
  const {machine,state}=frozenPre(p,false)
  need(isDeepStrictEqual(copy(checkpoint),state))
  const event=copy(delivery)
  need(event?.id===0)
  let error=p.initialError
  if(exact(event,'id,reject')){
    need(integer(event.reject))
    error=event.reject
  }else{
    need(exact(event,'id,value')&&integer(event.value))
    machine.write(state.reference,state.prior+event.value)
  }
  return {format:frozenFrame,plan:p,trace:state.trace,request:null,result:[...machine.result(),error]}
}

const redefineFormat='portable-own-same-value/1'
const redefineGrammar=parse(`export function run(){
  const o={};
  Object.defineProperty(o,'p',{value:0,writable:false,configurable:false});
  let threw=false;
  try{Object.defineProperty(o,'p',{value:0});}catch(error){threw=error instanceof TypeError;}
  const locked=Reflect.defineProperty(o,'p',{writable:false});
  const unlocked=Reflect.defineProperty(o,'p',{writable:true});
  const d=Object.getOwnPropertyDescriptor(o,'p');
  return [threw,locked,unlocked,Object.is(d.value,NaN),Object.is(d.value,-0),d.writable];
}`)

export function lowerRedefinition(source){
  need(typeof source==='string'&&source.length<=900)
  const file=parse(source),values=[]
  let writable
  function compare(want,got){
    const key=want.parent&&ts.isPropertyAssignment(want.parent)?want.parent.name.getText(redefineGrammar):null
    if(ts.isNumericLiteral(want)&&key==='value'){
      const spelling=got.getText(file)
      need(['NaN','0','-0'].includes(spelling))
      values.push(spelling)
      return
    }
    if(want.kind===ts.SyntaxKind.FalseKeyword&&key==='writable'&&want.parent.parent.properties.length===3){
      need([ts.SyntaxKind.TrueKeyword,ts.SyntaxKind.FalseKeyword].includes(got.kind))
      writable=got.kind===ts.SyntaxKind.TrueKeyword
      return
    }
    need(want.kind===got.kind)
    if(ts.isIdentifier(want)||ts.isStringLiteral(want)||ts.isNumericLiteral(want))need(want.text===got.text)
    const a=want.getChildren(redefineGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(redefineGrammar,file)
  return Object.freeze({format:redefineFormat,initial:values[0],next:values[1],writable})
}

export function runRedefinition(artifact){
  const p=copy(artifact)
  need(exact(p,'format,initial,next,writable')&&p.format===redefineFormat&&typeof p.writable==='boolean'&&
    [p.initial,p.next].every(x=>['NaN','0','-0'].includes(x)))
  const decode=x=>x==='NaN'?NaN:x==='-0'?-0:0
  const step=ownMachine()
  step('define','p',{kind:'data',value:decode(p.initial),writable:p.writable,configurable:false,enumerable:false})
  // DefinePropertyOrThrow and Reflect.defineProperty consume the same
  // success Boolean; their source-visible completion policies differ.
  const redefine=step('redefine','p',{value:decode(p.next)})
  const completion=redefine?normalCompletion:strictTypeError
  const locked=step('redefine','p',{writable:false})
  const unlocked=step('redefine','p',{writable:true})
  const descriptor=step('inspect','p')
  return [caughtTypeError(completion),locked,unlocked,Object.is(descriptor.value,NaN),
    Object.is(descriptor.value,-0),descriptor.writable]
}

const ownKeysFormat='portable-own-keys/1'
const ownKeysGrammar=parse(`export function run(){
  const a=Symbol('same'),b=Symbol('same'),c=Symbol.for('same'),d=Symbol.for('same');
  const o={};
  Object.defineProperty(o,'z',{value:0,enumerable:true});
  Object.defineProperty(o,a,{value:0,enumerable:true});
  Object.defineProperty(o,'10',{value:0,enumerable:true});
  Object.defineProperty(o,'01',{value:0,enumerable:true});
  Object.defineProperty(o,b,{value:0,enumerable:true});
  Object.defineProperty(o,'2',{value:0,enumerable:false});
  Object.defineProperty(o,c,{value:0,enumerable:true});
  Object.defineProperty(o,'4294967295',{value:0,enumerable:true});
  Object.defineProperty(o,'4294967294',{value:0,enumerable:true});
  return [Object.getOwnPropertyNames(o),Object.keys(o),Reflect.ownKeys(o).map(k=>k===a?'a':k===b?'b':k===c?'c':k),c===d];
}`)
const shortKey=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,16}$/.test(x)
function admitOwnKeys(artifact){
  const p=copy(artifact)
  need(exact(p,'format,keys,symbols')&&p.format===ownKeysFormat&&Array.isArray(p.keys)&&p.keys.length===6&&
    p.keys.every(shortKey)&&new Set(p.keys).size===6&&Array.isArray(p.symbols)&&p.symbols.length===4&&p.symbols.every(shortKey))
  return p
}

export function lowerOwnKeys(source){
  need(typeof source==='string'&&source.length<=1200)
  const file=parse(source),keys=[],symbols=[]
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isIdentifier(want)||ts.isNumericLiteral(want))need(want.text===got.text)
    if(ts.isStringLiteral(want)){
      if(ts.isCallExpression(want.parent)){
        const fn=want.parent.expression.getText(ownKeysGrammar)
        if(fn==='Symbol'||fn==='Symbol.for')symbols.push(got.text)
        else if(fn==='Object.defineProperty')keys.push(got.text)
        else need(want.text===got.text)
      }else need(want.text===got.text)
    }
    const a=want.getChildren(ownKeysGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(ownKeysGrammar,file)
  return admitOwnKeys({format:ownKeysFormat,keys,symbols})
}

function runSymbolScope(){
  const registry=new Map()
  let next=0
  return {
    local:description=>Object.freeze({mode:'local',id:next++,description}),
    registered(key){
      if(!registry.has(key))registry.set(key,Object.freeze({mode:'registered',id:next++,key}))
      return registry.get(key)
    },
  }
}

export function runOwnKeys(artifact){
  const p=admitOwnKeys(artifact)
  const [nameA,nameB,nameC,nameD]=p.symbols
  const symbols=runSymbolScope()
  const a=symbols.local(nameA),b=symbols.local(nameB)
  const c=symbols.registered(nameC),d=symbols.registered(nameD)
  const [k0,k1,k2,k3,k4,k5]=p.keys
  const step=ownMachine()
  for(const key of [k0,a,k1,k2,b,k3,c,k4,k5])
    step('define',key,{kind:'data',value:0,writable:false,configurable:false,enumerable:key!==k3})
  return [step('names'),step('keys'),step('ownKeys').map(k=>k===a?'a':k===b?'b':k===c?'c':k),c===d]
}

const inheritedSetFormat='portable-inherited-set/1'
const inheritedSetGrammar=parse(`export function run(){
  const proto={data:0,set via(n){this.own=n+this.data;}};
  Object.defineProperty(proto,'locked',{value:0,writable:false});
  const o=Object.create(proto);
  o.data=0;
  o.via=0;
  let blocked=false;
  try{o.locked=0;}catch(error){blocked=error instanceof TypeError;}
  return [o.own,o.data,o.locked,proto.data,proto.locked,Object.hasOwn(proto,'own'),Object.keys(o),blocked];
}`)

export function lowerInheritedSet(source){
  need(typeof source==='string'&&source.length<=800)
  const file=parse(source),values=[]
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isNumericLiteral(want)){
      need(/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
      values.push(Number(got.text))
      return
    }
    if(ts.isIdentifier(want)||ts.isStringLiteral(want))need(want.text===got.text)
    const a=want.getChildren(inheritedSetGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(inheritedSetGrammar,file)
  const [inherited,locked,shadow,arg,attempt]=values
  return Object.freeze({format:inheritedSetFormat,inherited,locked,shadow,arg,attempt})
}

export function runInheritedSet(artifact){
  const p=copy(artifact)
  need(exact(p,'arg,attempt,format,inherited,locked,shadow')&&p.format===inheritedSetFormat&&
    [p.inherited,p.locked,p.shadow,p.arg,p.attempt].every(v=>integer(v)&&v>=0&&v<=999))
  const proto=ownState(0),derived=ownState(1,proto)
  const base=ownMachine(proto),child=ownMachine(derived)
  base('define','data',{kind:'data',value:p.inherited,writable:true,configurable:true,enumerable:true})
  base('define','locked',{kind:'data',value:p.locked,writable:false,configurable:false,enumerable:false})
  const recipe={kind:'function',op:'set-own-from-receiver-data'}
  base('define','via',{kind:'accessor',setter:recipe,configurable:true,enumerable:true})
  need(child('inherited-set','data',p.shadow).kind==='normal')
  const effect=child('inherited-set','via',p.arg)
  need(effect.kind==='invoke'&&effect.receiver===derived.id&&effect.recipe===recipe)
  const receiverData=child('inherited-data','data')
  need(child('inherited-set','own',effect.arg+receiverData).kind==='normal')
  const refused=caughtTypeError(child('inherited-set','locked',p.attempt))
  return [child('inherited-data','own'),child('inherited-data','data'),child('inherited-data','locked'),
    base('inspect','data').value,base('inspect','locked').value,base('has','own'),child('keys'),refused]
}

const reflectGetFormat='portable-reflect-get/1'
const reflectGetGrammar=parse(`export function run(){
  const base={data:0,get view(){return this.data;}};
  const mid=Object.create(base);
  mid.data=0;
  const leaf=Object.create(mid);
  const other={data:0};
  const before=[leaf.view,Reflect.get(leaf,'view',other),Reflect.get(leaf,'data',other)];
  leaf.data=0;
  return [before,leaf.view,mid.view,base.view,Object.keys(leaf),Object.keys(mid)];
}`)

export function lowerReflectGet(source){
  need(typeof source==='string'&&source.length<=800)
  const file=parse(source),values=[]
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isNumericLiteral(want)){
      need(/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
      values.push(Number(got.text))
      return
    }
    if(ts.isIdentifier(want)||ts.isStringLiteral(want))need(want.text===got.text)
    const a=want.getChildren(reflectGetGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(reflectGetGrammar,file)
  const [base,mid,other,leaf]=values
  return Object.freeze({format:reflectGetFormat,base,mid,other,leaf})
}

export function runReflectGet(artifact){
  const p=copy(artifact)
  need(exact(p,'base,format,leaf,mid,other')&&p.format===reflectGetFormat&&
    [p.base,p.mid,p.other,p.leaf].every(v=>integer(v)&&v>=0&&v<=999))
  const base=ownState(0),mid=ownState(1,base),leaf=ownState(2,mid),other=ownState(3)
  const invokeById=[base,mid,leaf,other].map(ownMachine)
  const [baseStep,midStep,leafStep,otherStep]=invokeById
  const data=value=>({kind:'data',value,writable:true,configurable:true,enumerable:true})
  baseStep('define','data',data(p.base))
  otherStep('define','data',data(p.other))
  const recipe={kind:'function',op:'read-receiver-data'}
  baseStep('define','view',{kind:'accessor',getter:recipe,configurable:true,enumerable:true})
  need(midStep('inherited-set','data',p.mid).kind==='normal')
  function read(start,key,receiver){
    const completion=start('inherited-get',key,receiver)
    if(completion.kind==='normal')return completion.value
    need(completion.kind==='invoke'&&completion.recipe===recipe&&invokeById[completion.receiver])
    return invokeById[completion.receiver]('inherited-data','data')
  }
  const before=[read(leafStep,'view'),read(leafStep,'view',other.id),read(leafStep,'data',other.id)]
  need(leafStep('inherited-set','data',p.leaf).kind==='normal')
  return [before,read(leafStep,'view'),read(midStep,'view'),read(baseStep,'view'),leafStep('keys'),midStep('keys')]
}

const reflectSetFormat='portable-reflect-set/1'
const reflectSetGrammar=parse(`export function run(){
  const base={data:0,set via(n){this.own=n+this.data;}};
  const leaf=Object.create(base),other={data:0};
  const setter=Reflect.set(leaf,'via',0,other);
  const shadow=Reflect.set(leaf,'data',0,other);
  const fixed=Object.create(base);
  Object.preventExtensions(fixed);
  const noAdd=Reflect.set(leaf,'data',0,fixed);
  let threw=false;
  try{fixed.data=0;}catch(error){threw=error instanceof TypeError;}
  const locked={};
  Object.defineProperty(locked,'data',{value:0,writable:false});
  const noWrite=Reflect.set(leaf,'data',0,locked);
  return [setter,shadow,noAdd,threw,noWrite,other.own,other.data,base.data,
    Object.hasOwn(leaf,'own'),Object.hasOwn(fixed,'data'),locked.data];
}`)
const reflectSetParams=['base','other','arg','update','add','strict','locked','refused']

export function lowerReflectSet(source){
  need(typeof source==='string'&&source.length<=1000)
  const file=parse(source),values=[]
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isNumericLiteral(want)){
      need(/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
      values.push(Number(got.text))
      return
    }
    if(ts.isIdentifier(want)||ts.isStringLiteral(want))need(want.text===got.text)
    const a=want.getChildren(reflectSetGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(reflectSetGrammar,file)
  return Object.freeze({format:reflectSetFormat,...Object.fromEntries(reflectSetParams.map((k,i)=>[k,values[i]]))})
}

export function runReflectSet(artifact){
  const p=copy(artifact)
  need(exact(p,[...reflectSetParams,'format'].sort().join(','))&&p.format===reflectSetFormat&&
    reflectSetParams.every(k=>integer(p[k])&&p[k]>=0&&p[k]<=999))
  const base=ownState(0),leaf=ownState(1,base),other=ownState(2),fixed=ownState(3,base),locked=ownState(4)
  const machines=[base,leaf,other,fixed,locked].map(ownMachine)
  const [parent,start,alternate,sealed,lockedStep]=machines
  const data=(value,writable=true)=>({kind:'data',value,writable,configurable:writable,enumerable:writable})
  parent('define','data',data(p.base))
  alternate('define','data',data(p.other))
  const recipe={kind:'function',op:'set-own-from-receiver-data'}
  parent('define','via',{kind:'accessor',setter:recipe,configurable:true,enumerable:true})
  function finish(completion){
    if(completion.kind!=='invoke')return completion
    need(completion.recipe===recipe&&machines[completion.receiver])
    const receiver=machines[completion.receiver]
    return receiver('inherited-set','own',completion.arg+receiver('inherited-data','data'))
  }
  const reflect=(key,value,receiver)=>finish(start('reflect-set',key,value,receiver)).kind==='normal'
  const setter=reflect('via',p.arg,other),shadow=reflect('data',p.update,other)
  sealed('integrity','preventExtensions')
  const noAdd=reflect('data',p.add,fixed)
  const threw=caughtTypeError(sealed('inherited-set','data',p.strict))
  lockedStep('define','data',data(p.locked,false))
  const noWrite=reflect('data',p.refused,locked)
  return [setter,shadow,noAdd,threw,noWrite,alternate('inherited-data','own'),alternate('inherited-data','data'),
    parent('inherited-data','data'),start('has','own'),sealed('has','data'),lockedStep('inherited-data','data')]
}

const prototypeChangeFormat='portable-prototype-change/1'
const prototypeChangeGrammar=parse(`export function run(){
  const base={p:0},alt={p:0},leaf=Object.create(base);
  const before=leaf.p;
  const changed=Reflect.setPrototypeOf(leaf,alt);
  const inherited=leaf.p;
  leaf.p=0;
  let cycle=false;
  try{Object.setPrototypeOf(alt,leaf);}catch(error){cycle=error instanceof TypeError;}
  Object.preventExtensions(leaf);
  const same=Object.setPrototypeOf(leaf,alt)===leaf;
  const refused=Reflect.setPrototypeOf(leaf,base);
  return [before,changed,inherited,leaf.p,base.p,alt.p,cycle,same,refused,Object.getPrototypeOf(leaf)===alt];
}`)

export function lowerPrototypeChange(source){
  need(typeof source==='string'&&source.length<=900)
  const file=parse(source),values=[]
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isNumericLiteral(want)){
      need(/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
      values.push(Number(got.text))
      return
    }
    if(ts.isIdentifier(want))need(want.text===got.text)
    const a=want.getChildren(prototypeChangeGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(prototypeChangeGrammar,file)
  const [base,alt,shadow]=values
  return Object.freeze({format:prototypeChangeFormat,base,alt,shadow})
}

export function runPrototypeChange(artifact){
  const p=copy(artifact)
  need(exact(p,'alt,base,format,shadow')&&p.format===prototypeChangeFormat&&
    [p.base,p.alt,p.shadow].every(v=>integer(v)&&v>=0&&v<=999))
  const base=ownState(0),alt=ownState(1),leaf=ownState(2,base)
  const fromBase=ownMachine(base),fromAlt=ownMachine(alt),fromLeaf=ownMachine(leaf)
  const data=value=>({kind:'data',value,writable:true,configurable:true,enumerable:true})
  fromBase('define','p',data(p.base))
  fromAlt('define','p',data(p.alt))
  const before=fromLeaf('inherited-data','p')
  const changed=fromLeaf('prototype-set',alt)
  const inherited=fromLeaf('inherited-data','p')
  need(fromLeaf('inherited-set','p',p.shadow).kind==='normal')
  const objectSet=(step,prototype)=>step('prototype-set',prototype)?normalCompletion:strictTypeError
  const cycle=caughtTypeError(objectSet(fromAlt,leaf))
  fromLeaf('integrity','preventExtensions')
  const same=objectSet(fromLeaf,alt).kind==='normal'
  const refused=fromLeaf('prototype-set',base)
  return [before,changed,inherited,fromLeaf('inherited-data','p'),fromBase('inherited-data','p'),
    fromAlt('inherited-data','p'),cycle,same,refused,fromLeaf('prototype-is',alt)]
}

const spreadFormat='portable-object-spread/1'
const spreadGrammar=parse(`export function run(){
  const source={z:0,'10':0,get x(){observe('get');return 0;},'2':0};
  Object.defineProperty(source,'hidden',{value:0});
  const target={set x(n){observe('set');},first:0,...source,z:0};
  const d=Object.getOwnPropertyDescriptor(target,'x');
  return [Object.keys(target),target.z,d.value,d.writable,d.enumerable,d.configurable,Object.hasOwn(target,'hidden')];
}`)
const spreadFields=['z','ten','getter','two','hidden','first','overwrite']

export function lowerObjectSpread(source){
  need(typeof source==='string'&&source.length<=900)
  const file=parse(source),numbers=[]
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isNumericLiteral(want)){
      need(/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
      numbers.push(Number(got.text))
      return
    }
    if(ts.isIdentifier(want)||ts.isStringLiteral(want))need(want.text===got.text)
    const a=want.getChildren(spreadGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(spreadGrammar,file)
  return Object.freeze({format:spreadFormat,...Object.fromEntries(spreadFields.map((k,i)=>[k,numbers[i]]))})
}

// Snapshot key order once, but inspect and read each descriptor live.
// Writes by admitted getters can affect later reads, not the key snapshot.
function visitEnumerableOwn(source,includeSymbols,invoke,visit){
  const keys=source(includeSymbols?'ownKeys':'names')
  for(const key of keys){
    if(!source('inspect',key)?.enumerable)continue
    const read=source('read',key)
    visit(key,read.kind==='invoke'?invoke(read):read.value)
  }
}
// CopyDataProperties creates target data without using target Set.
function copyOwnData(source,target,invoke){
  visitEnumerableOwn(source,true,invoke,(key,value)=>target('create-data',key,value))
}

export function runObjectSpread(artifact){
  const p=copy(artifact)
  need(exact(p,[...spreadFields,'format'].sort().join(','))&&p.format===spreadFormat&&
    spreadFields.every(k=>integer(p[k])&&p[k]>=0&&p[k]<=999))
  const source=ownMachine(ownState(0)),target=ownMachine(ownState(1))
  const trace=[]
  source('create-data','z',p.z)
  source('create-data','10',p.ten)
  const get={kind:'function',op:'source-getter',value:p.getter}
  source('define','x',{kind:'accessor',getter:get,configurable:true,enumerable:true})
  source('create-data','2',p.two)
  source('define','hidden',{kind:'data',value:p.hidden,writable:false,configurable:false,enumerable:false})
  target('define','x',{kind:'accessor',setter:{kind:'function',op:'target-setter'},configurable:true,enumerable:true})
  target('create-data','first',p.first)
  copyOwnData(source,target,read=>{
    need(read.receiver===0&&read.recipe===get)
    trace.push('get')
    return get.value
  })
  target('create-data','z',p.overwrite)
  const d=target('inspect','x')
  return {trace,result:[target('keys'),target('read','z').value,d.value,d.writable,d.enumerable,d.configurable,
    target('has','hidden')]}
}

const symbolSpreadFormat='portable-symbol-spread/1'
const symbolSpreadGrammar=parse(`export function run(){
  const local=Symbol('same'),other=Symbol('same'),reg=Symbol.for('shared'),alias=Symbol.for('shared'),hidden=Symbol('same');
  const source={};
  Object.defineProperty(source,local,{value:0,enumerable:true});
  Object.defineProperty(source,reg,{value:0,enumerable:true});
  Object.defineProperty(source,other,{value:0,enumerable:true});
  Object.defineProperty(source,hidden,{value:0});
  const copy={...source};
  const d=Object.getOwnPropertyDescriptor(copy,local);
  return [copy[local],copy[other],copy[alias],Object.hasOwn(copy,hidden),Object.keys(copy).length,
    Reflect.ownKeys(copy).map(k=>k===local?'local':k===reg?'reg':k===other?'other':'unknown'),
    d.writable,d.enumerable,d.configurable];
}`)

export function lowerSymbolSpread(source){
  need(typeof source==='string'&&source.length<=1100)
  const file=parse(source),symbols=[],values=[]
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isIdentifier(want))need(want.text===got.text)
    if(ts.isNumericLiteral(want)){
      need(/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
      values.push(Number(got.text))
      return
    }
    if(ts.isStringLiteral(want)){
      const parent=want.parent
      if(ts.isCallExpression(parent)&&['Symbol','Symbol.for'].includes(parent.expression.getText(symbolSpreadGrammar)))
        symbols.push(got.text)
      else need(want.text===got.text)
    }
    const a=want.getChildren(symbolSpreadGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(symbolSpreadGrammar,file)
  return admitSymbolSpread({format:symbolSpreadFormat,symbols,values})
}
function admitSymbolSpread(artifact){
  const p=copy(artifact)
  need(exact(p,'format,symbols,values')&&p.format===symbolSpreadFormat&&Array.isArray(p.symbols)&&p.symbols.length===5&&
    p.symbols.every(shortKey)&&Array.isArray(p.values)&&p.values.length===4&&p.values.every(v=>integer(v)&&v>=0&&v<=999))
  return p
}

export function runSymbolSpread(artifact){
  const p=admitSymbolSpread(artifact)
  const symbols=runSymbolScope(),[a,b,c,d,e]=p.symbols
  const local=symbols.local(a),other=symbols.local(b),registered=symbols.registered(c),
    alias=symbols.registered(d),hidden=symbols.local(e)
  const source=ownMachine(ownState(0)),target=ownMachine(ownState(1))
  const keys=[local,registered,other,hidden]
  keys.forEach((key,i)=>source('define',key,{kind:'data',value:p.values[i],writable:false,configurable:false,enumerable:key!==hidden}))
  copyOwnData(source,target,()=>need(false))
  const read=key=>target('read',key).value??{kind:'undefined'}
  const descriptor=target('inspect',local)
  return [read(local),read(other),read(alias),target('has',hidden),target('keys').length,
    target('ownKeys').map(key=>key===local?'local':key===registered?'reg':key===other?'other':'unknown'),
    descriptor.writable,descriptor.enumerable,descriptor.configurable]
}

const destructureSourceFormat='portable-destructure-source/1'
const destructureSourceGrammar=parse(`export function run(mode){
  const source=mode===0?null:mode===1?undefined:mode===2?{}:mode===3?{p:null}:{p:0};
  let a=9,inner;
  try{
    {let {p:a=(observe('declare'),10)}=source;inner=a;}
    ({p:a=(observe('assign'),11)}=source);
    return [inner,a,false];
  }catch(error){return [inner,a,error instanceof TypeError];}
}`)

export function lowerDestructureSource(source){
  need(typeof source==='string'&&source.length<=900)
  const file=parse(source),values=[]
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isNumericLiteral(want)){
      const expected=want.getText(destructureSourceGrammar)
      if(['9','10','11'].includes(expected)){
        need(/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
        values.push(Number(got.text))
      }else need(expected===got.getText())
      return
    }
    if(ts.isIdentifier(want)||ts.isStringLiteral(want))need(want.text===got.text)
    const a=want.getChildren(destructureSourceGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(destructureSourceGrammar,file)
  const [initial,declared,assigned]=values
  return Object.freeze({format:destructureSourceFormat,initial,declared,assigned})
}

export function runDestructureSource(artifact,mode){
  const p=copy(artifact)
  need(exact(p,'assigned,declared,format,initial')&&p.format===destructureSourceFormat&&
    [p.initial,p.declared,p.assigned].every(v=>integer(v)&&v>=0&&v<=999)&&integer(mode)&&mode>=0&&mode<=4)
  const trace=[]
  const source=mode===0?null:mode===1?undefined:ownMachine()
  if(mode===3||mode===4)source('create-data','p',mode===3?null:0)
  let outer=p.initial,inner
  function bind(read,phase,fallback){
    // RequireObjectCoercible precedes all key reads and initializer effects.
    if(read===null||read===undefined)return strictTypeError
    const value=read('read','p').value
    if(value!==undefined)return {kind:'normal',value}
    trace.push(phase)
    return {kind:'normal',value:fallback}
  }
  const declare=bind(source,'declare',p.declared)
  if(declare.kind==='throw')return {trace,result:[{kind:'undefined'},outer,caughtTypeError(declare)]}
  {
    const local=declare.value
    inner=local
  }
  const assign=bind(source,'assign',p.assigned)
  if(assign.kind==='throw')return {trace,result:[inner,outer,caughtTypeError(assign)]}
  outer=assign.value
  return {trace,result:[inner,outer,false]}
}

const entriesFormat='portable-object-from-entries/1'
const entriesGrammar=parse(`export function run(){
  const local=Symbol('key');
  const pairs=[];
  const o=Object.fromEntries(pairs);
  const d=Object.getOwnPropertyDescriptor(o,local);
  return [Object.keys(o),Reflect.ownKeys(o).map(k=>k===local?'local':k),o.z,o[local],
    Object.hasOwn(o,'__proto__'),o['__proto__'],d.writable,d.enumerable,d.configurable,Object.getPrototypeOf(o)===Object.prototype];
}`)

export function lowerFromEntries(source){
  need(typeof source==='string'&&source.length<=1050)
  const file=parse(source)
  let description,entries
  const numeric=n=>{
    need(ts.isNumericLiteral(n)&&/^(0|[1-9][0-9]{0,2})$/.test(n.getText(file)))
    return Number(n.text)
  }
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isArrayLiteralExpression(want)&&ts.isVariableDeclaration(want.parent)&&want.parent.name.getText(entriesGrammar)==='pairs'){
      need(got.elements.length>=2&&got.elements.length<=6)
      entries=got.elements.map(pair=>{
        need(ts.isArrayLiteralExpression(pair)&&pair.elements.length===2)
        const [key,value]=pair.elements
        if(ts.isStringLiteral(key))return ['string',key.text,numeric(value)]
        if(ts.isIdentifier(key)){need(key.text==='local');return ['symbol',null,numeric(value)]}
        return ['index',numeric(key),numeric(value)]
      })
      return
    }
    if(ts.isStringLiteral(want)&&ts.isCallExpression(want.parent)&&want.parent.expression.getText(entriesGrammar)==='Symbol'){
      description=got.text
      return
    }
    if(ts.isIdentifier(want)||ts.isStringLiteral(want))need(want.text===got.text)
    const a=want.getChildren(entriesGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(entriesGrammar,file)
  return admitFromEntries({format:entriesFormat,description,entries})
}

function admitFromEntries(artifact){
  const p=copy(artifact)
  const bounded=n=>integer(n)&&n>=0&&n<=999
  need(exact(p,'description,entries,format')&&p.format===entriesFormat&&shortKey(p.description)&&
    Array.isArray(p.entries)&&p.entries.length>=2&&p.entries.length<=6)
  need(p.entries.every(row=>Array.isArray(row)&&row.length===3&&bounded(row[2])&&
    (row[0]==='string'&&shortKey(row[1])||row[0]==='index'&&bounded(row[1])||row[0]==='symbol'&&row[1]===null)))
  need(p.entries.some(row=>row[0]==='symbol'))
  return p
}

const ordinaryPrototype=Object.freeze({kind:'ordinary-object-prototype'})
export function runFromEntries(artifact){
  const p=admitFromEntries(artifact)
  const local=runSymbolScope().local(p.description)
  const slots=p.entries.map(row=>({present:true,value:row}))
  const iterator={index:0,done:false}
  const source={length:slots.length,slots}
  // The standard prototype is represented by a private identity, not a
  // live host object. Creating an own '__proto__' data key cannot change it.
  const result={state:ownState(),prototype:ordinaryPrototype}
  const step=ownMachine(result.state)
  for(const [kind,key,value] of drainArrayCursor(source,iterator,undefined)){
    const property=kind==='symbol'?local:kind==='index'?String(key):key
    step('create-data',property,value)
  }
  const descriptor=step('inspect',local)
  const read=key=>step('read',key).value??{kind:'undefined'}
  return [step('keys'),step('ownKeys').map(key=>key===local?'local':key),read('z'),read(local),
    step('has','__proto__'),read('__proto__'),descriptor.writable,descriptor.enumerable,descriptor.configurable,
    result.prototype===ordinaryPrototype]
}

const enumerationFormat='portable-object-enumeration/1'
const enumerationGrammar=parse(`export function run(pairs){
  const local=Symbol('local');
  const o={z:0,get gate(){observe('get');delete this.later;this.added=0;return 0;},later:0,'2':0,[local]:0};
  Object.defineProperty(o,'hidden',{value:0});
  const projected=pairs?Object.entries(o):Object.values(o);
  return [projected,Object.keys(o),Object.hasOwn(o,'later'),Object.hasOwn(o,'added')];
}`)
const enumerationFields=['z','added','returned','later','index','symbol','hidden']

export function lowerObjectEnumeration(source){
  need(typeof source==='string'&&source.length<=950)
  const file=parse(source),values=[]
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isNumericLiteral(want)){
      need(/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
      values.push(Number(got.text))
      return
    }
    if(ts.isIdentifier(want)||ts.isStringLiteral(want))need(want.text===got.text)
    const a=want.getChildren(enumerationGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(enumerationGrammar,file)
  return Object.freeze({format:enumerationFormat,...Object.fromEntries(enumerationFields.map((k,i)=>[k,values[i]]))})
}

export function runObjectEnumeration(artifact,pairs){
  const p=copy(artifact)
  need(exact(p,[...enumerationFields,'format'].sort().join(','))&&p.format===enumerationFormat&&
    enumerationFields.every(k=>integer(p[k])&&p[k]>=0&&p[k]<=999)&&typeof pairs==='boolean')
  const object=ownMachine(ownState(0)),local=runSymbolScope().local('local')
  const getter={kind:'function',op:'delete-then-add'}
  object('create-data','z',p.z)
  object('define','gate',{kind:'accessor',getter,configurable:true,enumerable:true})
  object('create-data','later',p.later)
  object('create-data','2',p.index)
  object('create-data',local,p.symbol)
  object('define','hidden',{kind:'data',value:p.hidden,writable:false,configurable:false,enumerable:false})
  const trace=[],projected=[]
  visitEnumerableOwn(object,false,(effect)=>{
    need(effect.recipe===getter&&effect.receiver===0)
    trace.push('get')
    need(object('delete','later').kind==='normal')
    need(object('write','added',p.added).kind==='normal')
    return p.returned
  },(key,value)=>projected.push(pairs?[key,value]:value))
  return {trace,result:[projected,object('keys'),object('has','later'),object('has','added')]}
}

const coercionFormat='portable-ordinary-coercion/1'
const coercionGrammar=parse(`export function run(stringHint,valueUseful,textUseful){
  const o={n:0,valueOf(){observe('valueOf');return valueUseful?this.n:{};},
    toString(){observe('toString');return textUseful?'12':{};}};
  try{return stringHint?String(o):Number(o);}catch(error){return error instanceof TypeError;}
}`)
const coercionText=x=>typeof x==='string'&&/^(0|[1-9][0-9]{0,2})$/.test(x)

export function lowerOrdinaryCoercion(source){
  need(typeof source==='string'&&source.length<=800)
  const file=parse(source)
  let number,text
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isNumericLiteral(want)){
      need(coercionText(got.getText()))
      number=Number(got.text)
      return
    }
    if(ts.isStringLiteral(want)&&want.text==='12'){need(coercionText(got.text));text=got.text;return}
    if(ts.isIdentifier(want)||ts.isStringLiteral(want))need(want.text===got.text)
    const a=want.getChildren(coercionGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(coercionGrammar,file)
  return Object.freeze({format:coercionFormat,number,text})
}

function ordinaryToPrimitive(receiver,hint,invoke){
  const names=hint==='string'?['toString','valueOf']:['valueOf','toString']
  for(const name of names){
    const recipe=receiver('read',name).value
    if(recipe?.kind!=='function')continue
    const candidate=invoke(recipe,receiver)
    if(candidate===null||typeof candidate!=='object'&&typeof candidate!=='function')return {kind:'normal',value:candidate}
  }
  return strictTypeError
}

export function runOrdinaryCoercion(artifact,stringHint,valueUseful,textUseful){
  const p=copy(artifact)
  need(exact(p,'format,number,text')&&p.format===coercionFormat&&integer(p.number)&&p.number>=0&&p.number<=999&&
    coercionText(p.text)&&[stringHint,valueUseful,textUseful].every(x=>typeof x==='boolean'))
  const receiver=ownMachine(ownState(0)),trace=[]
  receiver('create-data','n',p.number)
  const valueOf={kind:'function',op:'valueOf'},toString={kind:'function',op:'toString'}
  receiver('create-data','valueOf',valueOf)
  receiver('create-data','toString',toString)
  const completion=ordinaryToPrimitive(receiver,stringHint?'string':'number',(recipe,thisValue)=>{
    need(thisValue===receiver&&(recipe===valueOf||recipe===toString))
    trace.push(recipe.op)
    if(recipe===valueOf)return valueUseful?thisValue('read','n').value:{kind:'ordinary-object'}
    return textUseful?p.text:{kind:'ordinary-object'}
  })
  const result=completion.kind==='normal'?(stringHint?String(completion.value):Number(completion.value)):caughtTypeError(completion)
  return {trace,result}
}
