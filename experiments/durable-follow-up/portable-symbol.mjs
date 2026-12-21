import ts from 'typescript'
import {types} from 'node:util'

const format='portable-symbol-scope/1'
const need=(ok)=>{if(!ok)throw Error('Outside the portable Symbol profile')}
const text=(x)=>typeof x==='string'&&x.length<=64
const name=n=>n&&ts.isIdentifier(n)?n.text:undefined
const symbolMember=(node,member)=>node&&ts.isPropertyAccessExpression(node)&&!node.questionDotToken&&
  name(node.expression)==='Symbol'&&name(node.name)===member
const call=(n)=>n&&ts.isCallExpression(n)&&!n.questionDotToken&&!n.typeArguments&&n.arguments.length===1

export function lowerSymbol(source){
  need(typeof source==='string'&&source.length<=700)
  const file=ts.createSourceFile('symbol.mjs',source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)
  const [fn]=file.statements
  need(!file.parseDiagnostics.length&&file.statements.length===1&&ts.isFunctionDeclaration(fn)&&name(fn.name)==='run'&&
    !fn.type&&!fn.typeParameters&&!fn.asteriskToken&&fn.modifiers?.length===1&&fn.modifiers[0].kind===ts.SyntaxKind.ExportKeyword&&
    !fn.parameters.length&&fn.body?.statements.length>=2&&fn.body.statements.length<=7)
  const decls=[],names=new Map()
  const statements=[...fn.body.statements]
  const end=statements.pop()
  for(const stmt of statements){
    need(ts.isVariableStatement(stmt)&&!stmt.modifiers&&
      (stmt.declarationList.flags&ts.NodeFlags.BlockScoped)===ts.NodeFlags.Const)
    for(const d of stmt.declarationList.declarations){
      const n=name(d.name),init=d.initializer
      need(n&&n!=='Symbol'&&!names.has(n)&&!d.type&&!d.exclamationToken&&call(init))
      const [arg]=init.arguments
      const mode=name(init.expression)==='Symbol'?'local':symbolMember(init.expression,'for')?'registered':null
      need(mode&&ts.isStringLiteral(arg)&&text(arg.text)&&decls.length<6)
      names.set(n,decls.length);decls.push([mode,arg.text])
    }
  }
  need(ts.isReturnStatement(end)&&end.expression&&ts.isArrayLiteralExpression(end.expression)&&
    end.expression.elements.length>=1&&end.expression.elements.length<=8)
  const resolve=n=>{const slot=names.get(name(n));need(slot!==undefined);return slot}
  const projections=end.expression.elements.map(e=>{
    if(ts.isBinaryExpression(e)&&e.operatorToken.kind===ts.SyntaxKind.EqualsEqualsEqualsToken)
      return ['same',resolve(e.left),resolve(e.right)]
    need(call(e)&&symbolMember(e.expression,'keyFor'))
    return ['keyFor',resolve(e.arguments[0])]
  })
  return {format,decls,projections}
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

export function runSymbol(artifact){
  need(artifact&&typeof artifact==='object'&&!types.isProxy(artifact)&&
    [Object.prototype,null].includes(Object.getPrototypeOf(artifact)))
  const [version,decls,projections]=fields(artifact,['format','decls','projections'])
  need(version===format)
  const declarations=array(decls,1,6).map(row=>{
    const [mode,key]=array(row,2,2)
    need((mode==='local'||mode==='registered')&&text(key))
    return [mode,key]
  })
  const slot=n=>Number.isInteger(n)&&n>=0&&n<declarations.length
  const terms=array(projections,1,8).map(row=>{
    const args=array(row,2,3)
    const [op,a,b]=args
    need(slot(a)&&(op==='same'?args.length===3&&slot(b):op==='keyFor'&&args.length===2))
    return args
  })
  // Standalone modeled registry: no access to the host registry or other runs.
  const registry=new Map()
  let next=0
  const bindings=declarations.map(([mode,key])=>{
    if(mode==='local')return {id:next++,mode,description:key}
    if(!registry.has(key))registry.set(key,{id:next++,mode,key})
    return registry.get(key)
  })
  return terms.map(([op,a,b])=>op==='same'?bindings[a].id===bindings[b].id:
    bindings[a].mode==='registered'?bindings[a].key:{kind:'undefined'})
}
