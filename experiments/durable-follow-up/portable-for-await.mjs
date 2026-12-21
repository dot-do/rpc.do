import ts from 'typescript'
import {types} from 'node:util'

const format='portable-for-await/1'
const need=(ok)=>{if(!ok)throw Error('Outside the bounded portable for-await profile')}
const ident=(n,s)=>n&&ts.isIdentifier(n)&&n.text===s
const token=(n,k)=>n?.kind===ts.SyntaxKind[k]
const call=(n,name,arity)=>n&&ts.isCallExpression(n)&&ident(n.expression,name)&&
  !n.typeArguments&&!n.questionDotToken&&n.arguments.length===arity
const binary=(e,op,left)=>e&&ts.isBinaryExpression(e)&&token(e.operatorToken,op)&&ident(e.left,left)
function declaration(node,flag){
  need(node&&ts.isVariableDeclarationList(node)&&(node.flags&ts.NodeFlags.BlockScoped)===flag&&node.declarations.length===1)
  const d=node.declarations[0]
  need(ts.isIdentifier(d.name)&&!d.type&&!d.exclamationToken)
  return d
}
const small=(v)=>Number.isSafeInteger(v)&&Math.abs(v)<=1000&&!Object.is(v,-0)
const literal=(n)=>n&&ts.isNumericLiteral(n)&&/^(0|[1-9][0-9]{0,2})$/.test(n.getText())

export function lowerForAwait(source){
  need(typeof source==='string'&&source.length<=600)
  const file=ts.createSourceFile('for-await.mjs',source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)
  const [fn]=file.statements
  need(!file.parseDiagnostics.length&&file.statements.length===1&&ts.isFunctionDeclaration(fn)&&
    ident(fn.name,'run')&&!fn.asteriskToken&&!fn.typeParameters&&!fn.type&&!fn.parameters.length&&
    fn.modifiers?.map(x=>x.kind).join() === [ts.SyntaxKind.ExportKeyword,ts.SyntaxKind.AsyncKeyword].join()&&
    fn.body?.statements.length===3)
  const [init,loop,end]=fn.body.statements
  need(ts.isVariableStatement(init)&&!init.modifiers&&ts.isForOfStatement(loop)&&loop.awaitModifier&&
    call(loop.expression,'fixture',0)&&ts.isBlock(loop.statement)&&loop.statement.statements.length===3&&ts.isReturnStatement(end))
  const total=declaration(init.declarationList,ts.NodeFlags.Let)
  const item=declaration(loop.initializer,ts.NodeFlags.Const)
  const [body,control,add]=loop.statement.statements
  need(ts.isVariableStatement(body)&&!body.modifiers&&ts.isIfStatement(control)&&!control.elseStatement&&
    ts.isBreakStatement(control.thenStatement)&&!control.thenStatement.label&&ts.isExpressionStatement(add))
  const reply=declaration(body.declarationList,ts.NodeFlags.Const)
  const names=[total,item,reply].map(x=>x.name.text)
  const [s,i,r]=names
  need(new Set([...names,'fixture','pause']).size===5&&!item.initializer&&literal(total.initializer)&&
    token(reply.initializer,'AwaitExpression')&&call(reply.initializer.expression,'pause',1)&&
    ident(reply.initializer.expression.arguments[0],i)&&binary(control.expression,'EqualsEqualsEqualsToken',r)&&
    literal(control.expression.right)&&binary(add.expression,'EqualsToken',s)&&
    binary(add.expression.right,'PlusToken',s)&&ident(add.expression.right.right,r)&&ident(end.expression,s))
  return Object.freeze({format,start:Number(total.initializer.text),stop:Number(control.expression.right.text)})
}

function dataRecord(value,keys,alternative){
  need(value&&typeof value==='object'&&!types.isProxy(value)&&
    [Object.prototype,null].includes(Object.getPrototypeOf(value)))
  const descriptors=Object.getOwnPropertyDescriptors(value)
  if(alternative&&Object.hasOwn(descriptors,alternative[1]))keys=alternative
  need(Reflect.ownKeys(descriptors).length===keys.length&&keys.every(k=>descriptors[k]?.enumerable&&Object.hasOwn(descriptors[k],'value')))
  return Object.fromEntries(keys.map(k=>[k,descriptors[k].value]))
}

// Bounded single-run replay from an admitted journal, not a transport or an
// authentication mechanism. null acknowledges deterministic intrinsic jobs;
// only body replies carry caller-supplied values.
export function replayForAwait(artifact,journal){
  const plan=dataRecord(artifact,['format','start','stop'])
  need(plan.format===format&&[plan.start,plan.stop].every(v=>small(v)&&v>=0&&v<=999))
  need(Array.isArray(journal)&&!types.isProxy(journal)&&journal.length<=5)
  const rows=Object.getOwnPropertyDescriptors(journal)
  need(Reflect.ownKeys(rows).length===journal.length+1)
  let sum=plan.start,cursor=0,kind='next',pendingError
  const trace=[]
  let request=null
  for(let id=0;id<=journal.length;id++){
    if(kind===null){need(id===journal.length);break}
    request={id,kind,...(kind==='body'?{item:cursor}:{})}
    trace.push(kind==='body'?['body',cursor]:kind)
    if(id===journal.length)break
    need(rows[id]&&Object.hasOwn(rows[id],'value'))
    const row=dataRecord(rows[id].value,['id','value'],['id','reject'])
    const rejected=Object.hasOwn(row,'reject')
    need(row.id===id&&(rejected?typeof row.reject==='string'&&row.reject.length<=80:
      kind==='body'?small(row.value):row.value===null))
    request=null
    if(rejected){
      // AsyncIteratorClose awaits return even for an outstanding throw.
      // A rejected return replaces break, not the original throw.
      if(pendingError===undefined)pendingError=row.reject
      kind=kind==='body'?'close':null
    }
    else if(kind==='close')kind=null
    else if(kind==='next')kind=cursor===2?null:(cursor++,'body')
    else if(row.value===plan.stop)kind='close'
    else {sum+=row.value;kind='next'}
  }
  const finished=kind===null
  return {request,result:finished&&pendingError===undefined?sum:null,
    ...(finished&&pendingError!==undefined?{error:pendingError}:{}),trace}
}
