import ts from 'typescript'
import {types} from 'node:util'

const format='portable-base-class/1'
const need=(ok)=>{if(!ok)throw Error('Outside the portable base-class profile')}
const kind=(n,k)=>n?.kind===ts.SyntaxKind[k]
const name=(n)=>n&&ts.isIdentifier(n)?n.text:undefined
const integer=(x)=>Number.isSafeInteger(x)&&Math.abs(x)<=1000&&!Object.is(x,-0)
const fieldName=(s)=>typeof s==='string'&&/^[a-zA-Z][a-zA-Z0-9]*$/.test(s)&&
  !Object.hasOwn(Object.prototype,s)&&!['prototype','constructor'].includes(s)
const textNumber=(n)=>n&&ts.isNumericLiteral(n)&&/^(0|[1-9][0-9]{0,2})$/.test(n.getText())
const property=(n,receiver,k)=>n&&ts.isPropertyAccessExpression(n)&&!n.questionDotToken&&
  receiver(n.expression)&&name(n.name)===k
const thisField=(n,k)=>property(n,e=>kind(e,'ThisKeyword'),k)
const bin=(n,op)=>n&&ts.isBinaryExpression(n)&&kind(n.operatorToken,op)
const invoked=(n)=>n&&ts.isCallExpression(n)&&!n.questionDotToken&&!n.typeArguments

function constDecl(stmt){
  need(ts.isVariableStatement(stmt)&&!stmt.modifiers&&
    (stmt.declarationList.flags&ts.NodeFlags.BlockScoped)===ts.NodeFlags.Const&&stmt.declarationList.declarations.length===1)
  const d=stmt.declarationList.declarations[0]
  need(name(d.name)&&!d.type&&!d.exclamationToken)
  return d
}

export function lowerClass(source){
  need(typeof source==='string'&&source.length<=700)
  const ast=ts.createSourceFile('portable-class.mjs',source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)
  const [fn]=ast.statements
  need(!ast.parseDiagnostics.length&&ast.statements.length===1&&ts.isFunctionDeclaration(fn)&&name(fn.name)==='run'&&
    !fn.asteriskToken&&!fn.type&&!fn.typeParameters&&!fn.parameters.length&&fn.body?.statements.length===4&&
    fn.modifiers?.map(m=>m.kind).join() === [ts.SyntaxKind.ExportKeyword,ts.SyntaxKind.AsyncKeyword].join())
  const [cls,first,second,ret]=fn.body.statements
  need(ts.isClassDeclaration(cls)&&name(cls.name)&&!cls.modifiers&&!cls.typeParameters&&!cls.heritageClauses&&cls.members.length===3)
  const [field,ctor,read]=cls.members
  need(ts.isPropertyDeclaration(field)&&fieldName(name(field.name))&&!field.modifiers&&!field.type&&
    !field.questionToken&&!field.exclamationToken&&textNumber(field.initializer)&&ts.isConstructorDeclaration(ctor)&&
    !ctor.modifiers&&ctor.parameters.length===1&&ctor.body?.statements.length===1&&
    ts.isMethodDeclaration(read)&&fieldName(name(read.name))&&name(read.name)!==name(field.name)&&!read.modifiers&&
    !read.asteriskToken&&!read.typeParameters&&!read.type&&!read.questionToken&&!read.parameters.length&&read.body?.statements.length===1)
  const [arg]=ctor.parameters
  const [set]=ctor.body.statements
  const [get]=read.body.statements
  const k=name(field.name)
  need(name(arg.name)&&!arg.modifiers&&!arg.initializer&&!arg.type&&!arg.questionToken&&!arg.dotDotDotToken&&
    ts.isExpressionStatement(set)&&bin(set.expression,'EqualsToken')&&thisField(set.expression.left,k)&&
    bin(set.expression.right,'PlusToken')&&thisField(set.expression.right.left,k)&&name(set.expression.right.right)===name(arg.name)&&
    ts.isReturnStatement(get)&&thisField(get.expression,k))
  const a=constDecl(first),b=constDecl(second)
  const bindingNames=[name(cls.name),name(a.name),name(b.name)]
  need(new Set([...bindingNames,'pause']).size===4)
  for(const e of [a.initializer,b.initializer])
    need(e&&ts.isNewExpression(e)&&name(e.expression)===name(cls.name)&&!e.typeArguments&&e.arguments?.length===1)
  const [awaited]=a.initializer.arguments
  const [constant]=b.initializer.arguments
  need(kind(awaited,'AwaitExpression')&&invoked(awaited.expression)&&name(awaited.expression.expression)==='pause'&&
    awaited.expression.arguments.length===1&&ts.isStringLiteral(awaited.expression.arguments[0])&&textNumber(constant))
  need(ts.isReturnStatement(ret)&&kind(ret.expression,'ArrayLiteralExpression')&&ret.expression.elements.length===3)
  const [r1,r2,r3]=ret.expression.elements
  const method=name(read.name)
  need([r1,r2].every((r,i)=>invoked(r)&&!r.arguments.length&&property(r.expression,n=>name(n)===bindingNames[i+1],method))&&
    bin(r3,'EqualsEqualsEqualsToken')&&name(r3.left)===name(a.name)&&name(r3.right)===name(b.name))
  return Object.freeze(admit({format,field:k,initial:Number(field.initializer.text),second:Number(constant.text),label:awaited.expression.arguments[0].text}))
}

function record(value,keys){
  need(value&&typeof value==='object'&&!types.isProxy(value)&&
    [Object.prototype,null].includes(Object.getPrototypeOf(value)))
  const d=Object.getOwnPropertyDescriptors(value)
  need(Reflect.ownKeys(d).length===keys.length&&keys.every(k=>d[k]?.enumerable&&Object.hasOwn(d[k],'value')))
  return Object.fromEntries(keys.map(k=>[k,d[k].value]))
}
function admit(artifact){
  const p=record(artifact,['format','field','initial','second','label'])
  need(p.format===format&&fieldName(p.field)&&[p.initial,p.second].every(v=>integer(v)&&v>=0&&v<=999)&&
    typeof p.label==='string'&&/^[a-z][a-z0-9-]{0,15}$/.test(p.label))
  return p
}
export function beginClass(artifact){
  const plan=admit(artifact)
  return {format:'portable-class-frame/1',plan,request:{id:0,label:plan.label},heap:[]}
}
export function finishClass(artifact,delivery){
  const p=admit(artifact)
  const {id,value}=record(delivery,['id','value'])
  need(id===0&&integer(value))
  const heap=[]
  function construct(delta){
    const id=heap.length
    const receiver={id,fields:{[p.field]:p.initial}}
    heap.push(receiver)
    receiver.fields[p.field]+=delta
    return id
  }
  const a=construct(value),b=construct(p.second)
  const read=(id)=>heap[id].fields[p.field]
  return {result:[read(a),read(b),a===b],heap}
}
