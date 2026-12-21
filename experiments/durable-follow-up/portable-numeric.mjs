import ts from 'typescript'
import {types} from 'node:util'
import {scalarIdentity} from './portable-scalar-identity.mjs'

const legacyFormat='portable-numeric/1'
const format='portable-numeric/2'
const conversionFormat='portable-numeric/3'
const truthFormat='portable-numeric/4'
const sameValueFormat='portable-numeric/5'
const conversionCalls=new Set(['Number','String','Boolean'])
const truthOps=new Set(['Boolean','!','typeof'])
const rootFormat=op=>op==='Object.is'?sameValueFormat:truthOps.has(op)?truthFormat:conversionCalls.has(op)?conversionFormat:format
const need=(ok)=>{if(!ok)throw Error('Outside the portable numeric profile')}
const smallDecimal=s=>typeof s==='string'&&/^(0|[1-9][0-9]{0,23})$/.test(s)
const decimal=s=>typeof s==='string'&&/^(0|[1-9][0-9]{0,23})(\.[0-9]{1,24})?$/.test(s)
const shortText=s=>typeof s==='string'&&s.length<=64
const compareOps=new Set(['===','==','<','>'])
const ops=new Map([[ts.SyntaxKind.PlusToken,'+'],[ts.SyntaxKind.MinusToken,'-'],
  [ts.SyntaxKind.AsteriskToken,'*'],[ts.SyntaxKind.SlashToken,'/'],[ts.SyntaxKind.EqualsEqualsEqualsToken,'==='],[ts.SyntaxKind.EqualsEqualsToken,'=='],
  [ts.SyntaxKind.LessThanToken,'<'],[ts.SyntaxKind.GreaterThanToken,'>']])

export function lowerNumeric(source){
  need(typeof source==='string'&&source.length<=512)
  const file=ts.createSourceFile('numeric.mjs',source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)
  const [fn]=file.statements
  need(!file.parseDiagnostics.length&&file.statements.length===1&&ts.isFunctionDeclaration(fn)&&
    fn.name?.text==='run'&&fn.modifiers?.length===1&&fn.modifiers[0].kind===ts.SyntaxKind.ExportKeyword&&
    !fn.asteriskToken&&!fn.type&&!fn.typeParameters&&!fn.parameters.length&&fn.body?.statements.length===1)
  const [stmt]=fn.body.statements
  need(ts.isReturnStatement(stmt))
  function lower(n,depth=0,isRoot=true,allowText=false,allowPrimitive=false){
    need(n&&depth<=8)
    const child=e=>lower(e,depth+1,false)
    if(ts.isParenthesizedExpression(n))return lower(n.expression,depth+1,isRoot,allowText,allowPrimitive)
    if(ts.isCallExpression(n)){
      need(isRoot&&!n.questionDotToken&&!n.typeArguments)
      const callee=n.expression
      if(ts.isPropertyAccessExpression(callee)&&!callee.questionDotToken&&
        ts.isIdentifier(callee.expression)&&callee.expression.text==='Object'&&callee.name.text==='is'){
        need(n.arguments.length===2)
        return ['Object.is',...n.arguments.map(x=>lower(x,depth+1,false,true,true))]
      }
      need(ts.isIdentifier(callee)&&conversionCalls.has(callee.text)&&n.arguments.length===1)
      return [n.expression.text,lower(n.arguments[0],depth+1,false,true,true)]
    }
    if(ts.isTypeOfExpression(n)||ts.isPrefixUnaryExpression(n)&&n.operator===ts.SyntaxKind.ExclamationToken){
      need(isRoot)
      const typeOf=ts.isTypeOfExpression(n)
      return [typeOf?'typeof':'!',lower(typeOf?n.expression:n.operand,depth+1,false,true,true)]
    }
    if(allowPrimitive){
      if(n.kind===ts.SyntaxKind.NullKeyword)return ['literal',null]
      if(n.kind===ts.SyntaxKind.TrueKeyword)return ['literal',true]
      if(n.kind===ts.SyntaxKind.FalseKeyword)return ['literal',false]
      if(ts.isIdentifier(n)&&n.text==='undefined')return ['undefined',null]
    }
    if(ts.isStringLiteral(n)){need(allowText&&shortText(n.text));return ['string',n.text]}
    if(ts.isBigIntLiteral(n)){
      const spelling=n.getText().slice(0,-1)
      need(smallDecimal(spelling))
      return ['bigint',spelling]
    }
    if(ts.isNumericLiteral(n)){
      const spelling=n.getText()
      need(decimal(spelling))
      return ['number',spelling]
    }
    if(ts.isPrefixUnaryExpression(n)&&n.operator===ts.SyntaxKind.MinusToken)return ['neg',child(n.operand)]
    need(ts.isBinaryExpression(n)&&ops.has(n.operatorToken.kind))
    const op=ops.get(n.operatorToken.kind)
    const comparison=compareOps.has(op)
    need(!comparison||isRoot)
    return [op,lower(n.left,depth+1,false,comparison),lower(n.right,depth+1,false,comparison)]
  }
  const code=lower(stmt.expression)
  return {format:rootFormat(code[0]),code}
}

function data(value,keys){
  need(value&&typeof value==='object'&&!types.isProxy(value))
  const d=Object.getOwnPropertyDescriptors(value)
  need(Reflect.ownKeys(d).length===keys.length&&keys.every(k=>d[k]&&Object.hasOwn(d[k],'value')))
  return keys.map(k=>d[k].value)
}

export function runNumeric(artifact){
  need(artifact&&!types.isProxy(artifact)&&[Object.prototype,null].includes(Object.getPrototypeOf(artifact)))
  const [version,raw]=data(artifact,['format','code'])
  need([format,legacyFormat,conversionFormat,truthFormat,sameValueFormat].includes(version))
  const modern=version!==legacyFormat
  let nodes=0
  function admit(node,depth=0,allowText=false,allowPrimitive=false){
    need(depth<=8&&++nodes<=63&&Array.isArray(node)&&!types.isProxy(node)&&[2,3].includes(node.length))
    const [length,op,a,b]=data(node,node.length===2?['length','0','1']:['length','0','1','2'])
    if(op==='bigint'||op==='number'){need(length===2&&(modern&&op==='number'?decimal(a):smallDecimal(a)));return [op,a]}
    if(op==='string'){need(modern&&allowText&&length===2&&shortText(a));return [op,a]}
    if(op==='Object.is'){
      need(version===sameValueFormat&&depth===0&&length===3)
      return [op,admit(a,depth+1,true,true),admit(b,depth+1,true,true)]
    }
    if(conversionCalls.has(op)||truthOps.has(op)){
      need(version===rootFormat(op)&&depth===0&&length===2)
      return [op,admit(a,depth+1,true,true)]
    }
    if(op==='literal'||op==='undefined'){
      need(allowPrimitive&&length===2&&(op==='undefined'?a===null:a===null||typeof a==='boolean'))
      return [op,a]
    }
    if(op==='neg'){need(length===2);return [op,admit(a,depth+1)]}
    const comparison=compareOps.has(op)
    need(length===3&&[...ops.values()].includes(op)&&(!comparison||depth===0&&(modern||op==='===')))
    return [op,admit(a,depth+1,comparison),admit(b,depth+1,comparison)]
  }
  const normal=value=>({kind:'normal',value})
  const abrupt=name=>({kind:'throw',name})
  function evaluate([op,a,b]){
    if(op==='bigint')return normal(BigInt(a))
    if(op==='number')return normal(Number(a))
    if(op==='string'||op==='literal')return normal(a)
    if(op==='undefined')return normal(undefined)
    const lhs=evaluate(a)
    if(lhs.kind==='throw')return lhs
    const x=lhs.value
    // Fixed ECMAScript intrinsics on data-only primitive operands, not an
    // invocation of a source-defined method or object coercion.
    if(op==='Number')return normal(Number(x))
    if(op==='String')return normal(String(x))
    if(op==='Boolean')return normal(Boolean(x))
    if(op==='!')return normal(!x)
    if(op==='typeof')return normal(typeof x)
    if(op==='neg')return normal(-x)
    const rhs=evaluate(b)
    if(rhs.kind==='throw')return rhs
    const y=rhs.value
    // Only admitted primitive operands reach this fixed operator dispatch:
    // native primitive comparison preserves exact BigInt / Number ordering
    // without a lossy Number cast or evaluating any admitted source text.
    if(op==='===')return normal(scalarIdentity('strict',x,y))
    if(op==='Object.is')return normal(scalarIdentity('same',x,y))
    if(op==='==')return normal(x==y)
    if(op==='<')return normal(x<y)
    if(op==='>')return normal(x>y)
    if(typeof x!==typeof y)return abrupt('TypeError')
    if(op==='/'&&typeof y==='bigint'&&y===0n)return abrupt('RangeError')
    const result=op==='+'?x+y:op==='-'?x-y:op==='*'?x*y:x/y
    need(typeof result!=='bigint'||(result>-(1n<<256n)&&result<(1n<<256n)))
    return normal(result)
  }
  const code=admit(raw)
  need(version===legacyFormat||version===rootFormat(code[0]))
  const result=evaluate(code)
  if(result.kind==='throw')return result
  const v=result.value
  return normal({type:typeof v,value:typeof v==='bigint'?String(v):
    typeof v==='number'?(Object.is(v,-0)?'-0':Number.isFinite(v)?v:String(v)):v})
}
