import ts from 'typescript'
import {types} from 'node:util'

const format='portable-regexp/1'
const need=ok=>{if(!ok)throw Error('Outside the bounded portable RegExp profile')}
const name=n=>n&&ts.isIdentifier(n)?n.text:undefined
const pattern=s=>typeof s==='string'&&/^[a-zA-Z0-9]{1,12}$/.test(s)
const flag=s=>s==='g'||s==='y'
const input=s=>typeof s==='string'&&s.length<=64&&/^[\x20-\x7e]*$/.test(s)
const property=n=>n&&ts.isPropertyAccessExpression(n)&&!n.questionDotToken

export function lowerRegExp(source){
  need(typeof source==='string'&&source.length<=700)
  const file=ts.createSourceFile('regexp.mjs',source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)
  const [fn]=file.statements
  need(!file.parseDiagnostics.length&&file.statements.length===1&&ts.isFunctionDeclaration(fn)&&name(fn.name)==='run'&&
    !fn.type&&!fn.typeParameters&&!fn.asteriskToken&&fn.modifiers?.length===1&&fn.modifiers[0].kind===ts.SyntaxKind.ExportKeyword&&
    !fn.parameters.length&&fn.body?.statements.length>=2&&fn.body.statements.length<=7)
  const bindings=[],names=new Map()
  const resolve=n=>{const id=names.get(name(n));need(id!==undefined);return id}
  const body=[...fn.body.statements],end=body.pop()
  for(const stmt of body){
    need(ts.isVariableStatement(stmt)&&!stmt.modifiers&&
      (stmt.declarationList.flags&ts.NodeFlags.BlockScoped)===ts.NodeFlags.Const)
    for(const decl of stmt.declarationList.declarations){
      const n=name(decl.name),init=decl.initializer
      need(n&&!names.has(n)&&!decl.type&&!decl.exclamationToken&&init&&bindings.length<6)
      let row
      if(ts.isRegularExpressionLiteral(init)){
        const match=/^\/([a-zA-Z0-9]{1,12})\/([gy])$/.exec(init.getText())
        need(match)
        row=['allocate',match[1],match[2]]
      }else row=['alias',resolve(init)]
      names.set(n,bindings.length);bindings.push(row)
    }
  }
  need(ts.isReturnStatement(end)&&end.expression&&ts.isArrayLiteralExpression(end.expression)&&
    end.expression.elements.length>=1&&end.expression.elements.length<=12)
  const code=end.expression.elements.map(expr=>{
    if(property(expr)){
      need(name(expr.name)==='lastIndex')
      return ['index',resolve(expr.expression)]
    }
    need(ts.isCallExpression(expr)&&!expr.questionDotToken&&!expr.typeArguments&&expr.arguments.length===1&&
      property(expr.expression)&&name(expr.expression.name)==='test')
    const [arg]=expr.arguments
    need(ts.isStringLiteral(arg)&&input(arg.text))
    return ['test',resolve(expr.expression.expression),arg.text]
  })
  return {format,bindings,code}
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
const index=(n,length)=>Number.isInteger(n)&&n>=0&&n<length

export function runRegExp(artifact){
  need(artifact&&typeof artifact==='object'&&!types.isProxy(artifact)&&
    [Object.prototype,null].includes(Object.getPrototypeOf(artifact)))
  const [version,bindings,code]=fields(artifact,['format','bindings','code'])
  need(version===format)
  const declarations=array(bindings,1,6).map((row,i)=>{
    const args=array(row,2,3),[op,a,b]=args
    need(op==='allocate'?args.length===3&&pattern(a)&&flag(b):op==='alias'&&args.length===2&&index(a,i))
    return args
  })
  const terms=array(code,1,12).map(row=>{
    const args=array(row,2,3),[op,a,b]=args
    need(index(a,declarations.length)&&(op==='test'?args.length===3&&input(b):op==='index'&&args.length===2))
    return args
  })
  const heap=[],slots=[]
  for(const [op,a,b] of declarations){
    if(op==='alias')slots.push(slots[a])
    else {slots.push(heap.length);heap.push({pattern:a,flag:b,lastIndex:0})}
  }
  return terms.map(([op,slot,value])=>{
    const state=heap[slots[slot]]
    if(op==='index')return state.lastIndex
    // Native library matches admitted constant-width ASCII literals only.
    // Durable state is data; the ephemeral native object never escapes.
    const matcher=new RegExp(state.pattern,state.flag)
    matcher.lastIndex=state.lastIndex
    const matched=matcher.test(value)
    state.lastIndex=matcher.lastIndex
    return matched
  })
}
