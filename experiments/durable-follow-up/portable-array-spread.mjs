import ts from 'typescript'
import {types} from 'node:util'
import {advanceArrayCursor,drainArrayCursor} from './portable-array-cursor.mjs'
import {evaluateDefaultExpression} from './portable-helper-location.mjs'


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

const argumentFormat='portable-array-argument-spread/1'
const argumentFrame='portable-array-argument-spread-frame/1'
const argumentGrammar=parse(`export async function run(){
  const collect=(...args)=>args;
  const source=[,null,6],alias=source;
  const result=collect((alias[2]=await pause('lead')),...source,(alias.push(8),9));
  return [result.length,result[0],1 in result,result[1]===undefined,result[2]===null,
    result[3],result[4],source.length,source[3]];
}`)

export function lowerArgumentSpread(source){
  need(typeof source==='string'&&source.length<=800)
  const file=parse(source),values=[]
  let label
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isNumericLiteral(want)){
      const token=want.getText(argumentGrammar)
      if(['6','8','9'].includes(token)){
        need(/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
        values.push(Number(got.text))
      }else need(token===got.getText())
      return
    }
    if(ts.isStringLiteral(want)){need(requestLabel(got.text));label=got.text;return}
    if(ts.isIdentifier(want))need(want.text===got.text)
    const a=want.getChildren(argumentGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(argumentGrammar,file)
  const [initialThird,pushed,trailing]=values
  return Object.freeze({format:argumentFormat,initialThird,pushed,trailing,label})
}

function argumentPlan(artifact){
  const [format,initialThird,pushed,trailing,label]=fields(artifact,['format','initialThird','pushed','trailing','label'])
  need(format===argumentFormat&&[initialThird,pushed,trailing].every(integer)&&requestLabel(label))
  return {format,initialThird,pushed,trailing,label}
}

export function beginArgumentSpread(artifact){
  const p=argumentPlan(artifact)
  return {format:argumentFrame,plan:JSON.stringify(p),initialThird:p.initialThird,request:{id:0,label:p.label}}
}

export function finishArgumentSpread(artifact,checkpoint,reply){
  const p=argumentPlan(artifact)
  const [version,pin,initial,request]=fields(checkpoint,['format','plan','initialThird','request'])
  const [requestId,label]=fields(request,['id','label'])
  need(version===argumentFrame&&pin===JSON.stringify(p)&&initial===p.initialThird&&requestId===0&&label===p.label)
  const [id,leading]=fields(reply,['id','value'])
  need(id===0&&integer(leading))
  const source={length:3,slots:[{present:false},present(null),present(initial)]}
  const alias=source
  // Complete the paused leading assignment, then iterate the spread argument,
  // then perform the trailing comma expression before invoking the fixed callee.
  alias.slots[2]=present(leading)
  const spread=drainArrayCursor(source,{index:0,done:false},undefinedValue)
  alias.slots.push(present(p.pushed));alias.length++
  const collect=args=>args.map(present)
  const result=collect([leading,...spread,p.trailing])
  return [result.length,result[0].value,result[1].present,result[1].value===undefinedValue,result[2].value===null,
    result[3].value,result[4].value,source.length,source.slots[3].value]
}

const defaultSpreadFormat='portable-default-argument-spread/1'
const defaultsGrammar=parse(`export function run(){
  function collect(a=2,b=a+3,...tail){
    const prior=arguments[0];
    a=8;
    return [prior,arguments[0],b,tail.length,0 in tail,tail[0]===undefined,tail[1]===null,arguments.length,0 in arguments,a];
  }
  const sparse=[,,,null],nulls=[null,null,,null];
  return [collect(...sparse),collect(...nulls),collect()];
}`)

export function lowerDefaultsFromSpread(source){
  need(typeof source==='string'&&source.length<=850)
  const file=parse(source),values=[]
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isNumericLiteral(want)){
      const token=want.getText(defaultsGrammar)
      if(['2','3','8'].includes(token)){
        need(/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
        values.push(Number(got.text))
      }else need(token===got.getText())
      return
    }
    if(ts.isIdentifier(want))need(want.text===got.text)
    const a=want.getChildren(defaultsGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(defaultsGrammar,file)
  const [first,offset,write]=values
  return Object.freeze({format:defaultSpreadFormat,first,offset,write})
}

export function runDefaultsFromSpread(artifact){
  const [format,first,offset,write]=fields(artifact,['format','first','offset','write'])
  need(format===defaultSpreadFormat&&[first,offset,write].every(integer))
  const hole=()=>({present:false})
  const sparse={length:4,slots:[hole(),hole(),hole(),present(null)]}
  const nulls={length:4,slots:[present(null),present(null),hole(),present(null)]}
  function invoke(argList){
    // Strict/non-simple function: argument slots do not alias parameters.
    const args=argList.map(present),parameters=[]
    const read=(list,i)=>list[i]?.present?list[i].value:undefinedValue
    const defaults=[['value',first],['eager','+',['parameter',0],['value',offset]]]
    for(let i=0;i<defaults.length;i++){
      const passed=read(args,i)
      if(passed!==undefinedValue)parameters.push(passed)
      else{
        const evaluated=evaluateDefaultExpression(defaults[i],parameters,null,need)
        need(!evaluated.error)
        parameters.push(evaluated.value)
      }
    }
    const tail=argList.slice(2).map(present)
    const prior=read(args,0)
    parameters[0]=write
    return [prior,read(args,0),parameters[1],tail.length,Boolean(tail[0]),read(tail,0)===undefinedValue,
      read(tail,1)===null,args.length,Boolean(args[0]),parameters[0]]
  }
  const spread=source=>drainArrayCursor(source,{index:0,done:false},undefinedValue)
  return [invoke(spread(sparse)),invoke(spread(nulls)),invoke([])]
}

const bindingFormat='portable-array-binding-defaults/1'
const earlierBindingFormat='portable-array-binding-defaults/2'
const bindingGrammar=parse(`export function run(forward){
  let b=90;
  try{
    if(forward){
      let [a=(observe('a'),b),b=(observe('b'),2)]=[,];
      return [a,b];
    }
    let [a=(observe('a'),1),b=(observe('b'),a+2)]=[,];
    return [a,b];
  }catch(error){return [error instanceof ReferenceError,b];}
}`)

function lowerEarlierBindings(file){
  const [fn]=file.statements
  need(file.statements.length===1&&ts.isFunctionDeclaration(fn)&&fn.name?.text==='run'&&
    !fn.asteriskToken&&!fn.type&&!fn.typeParameters&&!fn.parameters.length&&fn.body?.statements.length===2&&
    fn.modifiers?.length===1&&fn.modifiers[0].kind===ts.SyntaxKind.ExportKeyword)
  const [stmt,ret]=fn.body.statements
  need(ts.isVariableStatement(stmt)&&!stmt.modifiers&&stmt.declarationList.declarations.length===1&&
    [ts.NodeFlags.Let,ts.NodeFlags.Const].includes(stmt.declarationList.flags&ts.NodeFlags.BlockScoped))
  const [decl]=stmt.declarationList.declarations
  need(!decl.type&&!decl.exclamationToken&&ts.isArrayBindingPattern(decl.name)&&decl.name.elements.length===2&&
    decl.initializer&&ts.isArrayLiteralExpression(decl.initializer)&&decl.initializer.elements.length<=2&&
    decl.initializer.elements.every(ts.isOmittedExpression))
  const [a,b]=decl.name.elements
  for(const element of [a,b])need(ts.isBindingElement(element)&&ts.isIdentifier(element.name)&&
    !element.dotDotDotToken&&!element.propertyName&&element.initializer&&!['observe'].includes(element.name.text))
  need(a.name.text!==b.name.text)
  function unwrap(node,label){
    if(!ts.isParenthesizedExpression(node))return {node,observed:false}
    const x=node.expression
    need(ts.isBinaryExpression(x)&&x.operatorToken.kind===ts.SyntaxKind.CommaToken&&
      ts.isCallExpression(x.left)&&!x.left.questionDotToken&&!x.left.typeArguments&&
      ts.isIdentifier(x.left.expression)&&x.left.expression.text==='observe'&&x.left.arguments.length===1&&
      ts.isStringLiteral(x.left.arguments[0])&&x.left.arguments[0].text===label)
    return {node:x.right,observed:true}
  }
  const first=unwrap(a.initializer,'a'),second=unwrap(b.initializer,'b')
  const e=second.node
  function literal(n){
    need(ts.isNumericLiteral(n)&&/^(0|[1-9][0-9]{0,2})$/.test(n.getText(file)))
    return Number(n.text)
  }
  need(ts.isBinaryExpression(e)&&e.operatorToken.kind===ts.SyntaxKind.PlusToken&&
    ts.isIdentifier(e.left)&&e.left.text===a.name.text)
  need(ts.isReturnStatement(ret)&&ret.expression&&ts.isArrayLiteralExpression(ret.expression)&&
    ret.expression.elements.length===2&&ret.expression.elements.every((n,i)=>ts.isIdentifier(n)&&n.text===[a,b][i].name.text))
  return Object.freeze({format:earlierBindingFormat,first:literal(first.node),offset:literal(e.right),
    holes:decl.initializer.elements.length,observeFirst:first.observed,observeSecond:second.observed})
}

export function lowerBindingDefaults(source){
  need(typeof source==='string'&&source.length<=850)
  const file=parse(source),values=[]
  if(file.statements[0]?.parameters?.length===0)return lowerEarlierBindings(file)
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isNumericLiteral(want)){
      need(/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
      values.push(Number(got.text))
      return
    }
    if(ts.isIdentifier(want)||ts.isStringLiteral(want))need(want.text===got.text)
    const a=want.getChildren(bindingGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(bindingGrammar,file)
  const [outer,later,first,offset]=values
  return Object.freeze({format:bindingFormat,outer,later,first,offset})
}

export function runBindingDefaults(artifact,forward){
  need(artifact&&typeof artifact==='object'&&!types.isProxy(artifact))
  if(Object.hasOwn(artifact,'holes')){
    const [format,first,offset,holes,observeFirst,observeSecond]=fields(artifact,
      ['format','first','offset','holes','observeFirst','observeSecond'])
    need(format===earlierBindingFormat&&[first,offset,holes].every(integer)&&holes<=2&&
      typeof observeFirst==='boolean'&&typeof observeSecond==='boolean'&&forward===undefined)
    const defaults=[['value',first],['eager','+',['parameter',0],['value',offset]]]
    return runOrderedArrayBinding(holes,defaults,[observeFirst,observeSecond])
  }
  const [format,outer,later,first,offset]=fields(artifact,['format','outer','later','first','offset'])
  need(format===bindingFormat&&[outer,later,first,offset].every(integer)&&typeof forward==='boolean')
  const defaults=forward?[['parameter',1],['value',later]]:
    [['value',first],['eager','+',['parameter',0],['value',offset]]]
  return runOrderedArrayBinding(1,defaults,[true,true],outer)
}

function runOrderedArrayBinding(holes,defaults,observations,outer){
  const source={length:holes,slots:Array.from({length:holes},()=>({present:false}))},cursor={index:0,done:false}
  const trace=[],bindings=[]
  for(let i=0;i<defaults.length;i++){
    const next=advanceArrayCursor(source,cursor,undefinedValue)
    let value=next.value
    if(value===undefinedValue){
      if(observations[i])trace.push(i===0?'a':'b')
      // Slots absent from bindings are lexically uninitialized, not outer reads.
      const evaluated=evaluateDefaultExpression(defaults[i],bindings,null,need)
      if(evaluated.error)return {result:[evaluated.error.error==='ReferenceError',outer],trace}
      value=evaluated.value
    }
    bindings.push(value)
  }
  return {result:bindings,trace}
}

const protectedLengthFormat='portable-protected-array-length/1'
const protectedLengthGrammar=parse(`export function run(reflect,writable){
  const a=[11,12,13,14];
  Object.defineProperty(a,'1',{configurable:false});
  let outcome=null,threw=false;
  if(reflect)outcome=Reflect.defineProperty(a,'length',{value:10,writable:writable});
  else try{Object.defineProperty(a,'length',{value:10,writable:writable});}catch(e){threw=e instanceof TypeError;}
  const stopped=[a.length,1 in a,2 in a,3 in a,Object.getOwnPropertyDescriptor(a,'length').writable];
  let blocked=false;
  try{a.length=15;}catch(e){blocked=e instanceof TypeError;}
  return [outcome,threw,stopped,blocked,a.length,2 in a,a[1]];
}`)

export function lowerProtectedArrayLength(source){
  need(typeof source==='string'&&source.length<=1050)
  const file=parse(source),values=[]
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isNumericLiteral(want)){
      const token=want.getText(protectedLengthGrammar)
      if(['10','11','12','13','14','15'].includes(token)){
        need(/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
        values.push(Number(got.text))
      }else need(token===got.getText())
      return
    }
    if(ts.isIdentifier(want)||ts.isStringLiteral(want))need(want.text===got.text)
    const a=want.getChildren(protectedLengthGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(protectedLengthGrammar,file)
  const [a,b,c,d,reflectLength,objectLength,after]=values
  need([reflectLength,objectLength,after].every(x=>x<=4))
  return Object.freeze({format:protectedLengthFormat,a,b,c,d,reflectLength,objectLength,after})
}

// ArraySetLength's descending deletion is observable even when the operation
// fails. A requested lock is deferred until the deleting phase is over.
function descriptorArray(values,protectedIndex=-1){
  return {length:values.length,writable:true,slots:new Map(values.map((value,index)=>
    [index,{value,configurable:index!==protectedIndex,writable:true,enumerable:true}]))}
}

function defineNewArrayIndex(state,index,descriptor){
  need(!state.slots.has(index))
  if(index>=state.length&&!state.writable)return false
  state.slots.set(index,{...descriptor})
  if(index>=state.length)state.length=index+1
  return true
}

function assignArrayIndex(state,index,value){
  const prior=state.slots.get(index)
  if(!prior)return defineNewArrayIndex(state,index,{value,writable:true,configurable:true,enumerable:true})
  if(!prior.writable)return false
  prior.value=value
  return true
}

function setProtectedLength(state,requested,writable){
  if(!state.writable)return false
  if(requested<state.length){
    for(let index=state.length-1;index>=requested;index--){
      if(state.slots.get(index)?.configurable===false){
        state.length=index+1
        state.writable=writable
        return false
      }
      state.slots.delete(index)
    }
  }
  state.length=requested
  state.writable=writable
  return true
}

export function runProtectedArrayLength(artifact,reflect,writable){
  const [format,a,b,c,d,reflectLength,objectLength,after]=fields(artifact,
    ['format','a','b','c','d','reflectLength','objectLength','after'])
  need(format===protectedLengthFormat&&[a,b,c,d,reflectLength,objectLength,after].every(integer)&&
    [reflectLength,objectLength,after].every(x=>x<=4)&&typeof reflect==='boolean'&&typeof writable==='boolean')
  const state=descriptorArray([a,b,c,d],1)
  const succeeded=setProtectedLength(state,reflect?reflectLength:objectLength,writable)
  const outcome=reflect?succeeded:null,threw=!reflect&&!succeeded
  const stopped=[state.length,state.slots.has(1),state.slots.has(2),state.slots.has(3),state.writable]
  const blocked=!setProtectedLength(state,after,state.writable)
  return [outcome,threw,stopped,blocked,state.length,state.slots.has(2),state.slots.get(1).value]
}

const indexedFormat='portable-array-index-define/1'
const indexedGrammar=parse(`export function run(writable){
  const a=[11];
  Object.defineProperty(a,'length',{writable:writable});
  const reflected=Reflect.defineProperty(a,'2',{value:12,configurable:true});
  let threw=false,assignmentThrew=false;
  try{Object.defineProperty(a,'3',{value:13,configurable:true});}catch(e){threw=e instanceof TypeError;}
  try{a[4]=14;}catch(e){assignmentThrew=e instanceof TypeError;}
  a[0]=15;
  const reflectedDescriptor=Object.getOwnPropertyDescriptor(a,'2'),ordinaryDescriptor=Object.getOwnPropertyDescriptor(a,'4');
  return [reflected,threw,assignmentThrew,a.length,1 in a,2 in a,3 in a,4 in a,a[0],
    reflectedDescriptor===undefined?null:reflectedDescriptor.writable,ordinaryDescriptor===undefined?null:ordinaryDescriptor.writable];
}`)

export function lowerArrayIndexDefine(source){
  need(typeof source==='string'&&source.length<=1150)
  const file=parse(source),values=[]
  function compare(want,got){
    need(want.kind===got.kind)
    if(ts.isNumericLiteral(want)){
      const token=want.getText(indexedGrammar)
      if(['11','12','13','14','15'].includes(token)){
        need(/^(0|[1-9][0-9]{0,2})$/.test(got.getText()))
        values.push(Number(got.text))
      }else need(token===got.getText())
      return
    }
    if(ts.isIdentifier(want)||ts.isStringLiteral(want))need(want.text===got.text)
    const a=want.getChildren(indexedGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(indexedGrammar,file)
  const [initial,reflected,defined,assigned,changed]=values
  return Object.freeze({format:indexedFormat,initial,reflected,defined,assigned,changed})
}

export function runArrayIndexDefine(artifact,writable){
  const [format,initial,reflected,defined,assigned,changed]=fields(artifact,
    ['format','initial','reflected','defined','assigned','changed'])
  need(format===indexedFormat&&[initial,reflected,defined,assigned,changed].every(integer)&&typeof writable==='boolean')
  const a=descriptorArray([initial])
  need(setProtectedLength(a,a.length,writable))
  const descriptor=value=>({value,writable:false,configurable:true,enumerable:false})
  const reflectedResult=defineNewArrayIndex(a,2,descriptor(reflected))
  const threw=!defineNewArrayIndex(a,3,descriptor(defined))
  const assignmentThrew=!assignArrayIndex(a,4,assigned)
  need(assignArrayIndex(a,0,changed))
  const own=index=>a.slots.has(index)
  return [reflectedResult,threw,assignmentThrew,a.length,own(1),own(2),own(3),own(4),a.slots.get(0).value,
    a.slots.get(2)?.writable??null,a.slots.get(4)?.writable??null]
}
