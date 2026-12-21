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

function record(value,keys,alternate){
  need(value&&typeof value==='object'&&!types.isProxy(value)&&
    [Object.prototype,null].includes(Object.getPrototypeOf(value)))
  const d=Object.getOwnPropertyDescriptors(value)
  if(alternate&&Object.hasOwn(d,alternate[0]))keys=alternate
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

const derivedFormat='portable-derived-class/1'
const superMethodFormat='portable-derived-class/2'

export function lowerDerivedClass(source){
  need(typeof source==='string'&&source.length<=700)
  const file=ts.createSourceFile('portable-derived-class.mjs',source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)
  const [fn]=file.statements
  need(!file.parseDiagnostics.length&&file.statements.length===1&&ts.isFunctionDeclaration(fn)&&name(fn.name)==='run'&&
    !fn.asteriskToken&&!fn.type&&!fn.typeParameters&&!fn.parameters.length&&fn.body?.statements.length===4&&
    fn.modifiers?.map(m=>m.kind).join()===[ts.SyntaxKind.ExportKeyword,ts.SyntaxKind.AsyncKeyword].join())
  const [base,derived,instance,ret]=fn.body.statements
  for(const cls of [base,derived])
    need(ts.isClassDeclaration(cls)&&name(cls.name)&&!cls.modifiers&&!cls.typeParameters&&[2,3].includes(cls.members.length))
  need(base.members.length===derived.members.length)
  const withMethod=base.members.length===3
  const extendsClauses=derived.heritageClauses
  const parent=extendsClauses?.[0]?.types[0]
  need(!base.heritageClauses&&extendsClauses?.length===1&&extendsClauses[0].token===ts.SyntaxKind.ExtendsKeyword&&
    extendsClauses[0].types.length===1&&name(parent?.expression)===name(base.name)&&!parent.typeArguments)
  function members(cls,count){
    const [field,ctor]=cls.members
    need(ts.isPropertyDeclaration(field)&&fieldName(name(field.name))&&!field.modifiers&&!field.type&&
      !field.questionToken&&!field.exclamationToken&&ts.isConstructorDeclaration(ctor)&&!ctor.modifiers&&
      ctor.parameters.length===1&&ctor.body?.statements.length===count)
    const [arg]=ctor.parameters
    need(name(arg.name)&&!arg.modifiers&&!arg.initializer&&!arg.type&&!arg.questionToken&&!arg.dotDotDotToken)
    return {field:name(field.name),init:field.initializer,arg:name(arg.name),body:ctor.body.statements}
  }
  const a=members(base,1),b=members(derived,2)
  const [superStmt,after]=b.body
  function adjustment(stmt,key){
    need(ts.isExpressionStatement(stmt)&&bin(stmt.expression,'EqualsToken')&&thisField(stmt.expression.left,key)&&
      bin(stmt.expression.right,'PlusToken')&&thisField(stmt.expression.right.left,key))
    return stmt.expression.right.right
  }
  const change=adjustment(after,b.field)
  need(a.field!==b.field&&textNumber(a.init)&&name(adjustment(a.body[0],a.field))===a.arg&&
    bin(b.init,'PlusToken')&&thisField(b.init.left,a.field)&&textNumber(b.init.right)&&textNumber(change)&&
    ts.isExpressionStatement(superStmt)&&invoked(superStmt.expression)&&kind(superStmt.expression.expression,'SuperKeyword')&&
    superStmt.expression.arguments.length===1)
  const [superArg]=superStmt.expression.arguments
  need(bin(superArg,'PlusToken')&&name(superArg.left)===b.arg&&textNumber(superArg.right))
  const obj=constDecl(instance),create=obj.initializer
  need(new Set([name(base.name),name(derived.name),name(obj.name),'pause']).size===4&&create&&ts.isNewExpression(create)&&
    name(create.expression)===name(derived.name)&&!create.typeArguments&&create.arguments?.length===1)
  const [awaited]=create.arguments
  need(kind(awaited,'AwaitExpression')&&invoked(awaited.expression)&&name(awaited.expression.expression)==='pause'&&
    awaited.expression.arguments.length===1&&ts.isStringLiteral(awaited.expression.arguments[0])&&
    ts.isReturnStatement(ret)&&kind(ret.expression,'ArrayLiteralExpression')&&ret.expression.elements.length===2)
  const [first,second]=ret.expression.elements
  const onObject=n=>name(n)===name(obj.name)
  need(property(first,onObject,a.field))
  let method
  if(withMethod){
    function methodReturn(cls){
      const m=cls.members[2]
      need(ts.isMethodDeclaration(m)&&fieldName(name(m.name))&&!m.modifiers&&!m.asteriskToken&&!m.typeParameters&&
        !m.type&&!m.questionToken&&!m.parameters.length&&m.body?.statements.length===1&&ts.isReturnStatement(m.body.statements[0]))
      return m.body.statements[0].expression
    }
    const baseRead=methodReturn(base),derivedRead=methodReturn(derived)
    method=name(base.members[2].name)
    need(method===name(derived.members[2].name)&&method!==a.field&&method!==b.field&&
      thisField(baseRead,a.field)&&bin(derivedRead,'PlusToken')&&thisField(derivedRead.right,b.field)&&
      invoked(derivedRead.left)&&!derivedRead.left.arguments.length&&
      property(derivedRead.left.expression,n=>kind(n,'SuperKeyword'),method)&&
      invoked(second)&&!second.arguments.length&&property(second.expression,onObject,method))
  }else need(property(second,onObject,b.field))
  return Object.freeze(admitDerived({format:withMethod?superMethodFormat:derivedFormat,
    ...(withMethod?{method}:{}),base:a.field,derived:b.field,initial:Number(a.init.text),
    superOffset:Number(superArg.right.text),derivedOffset:Number(b.init.right.text),bodyOffset:Number(change.text),
    label:awaited.expression.arguments[0].text}))
}

function admitDerived(artifact){
  const keys=['format','base','derived','initial','superOffset','derivedOffset','bodyOffset','label']
  const p=record(artifact,keys,['method',...keys])
  const withMethod=Object.hasOwn(p,'method')
  need(p.format===(withMethod?superMethodFormat:derivedFormat)&&
    (!withMethod||fieldName(p.method)&&p.method!==p.base&&p.method!==p.derived)&&
    fieldName(p.base)&&fieldName(p.derived)&&p.base!==p.derived&&
    [p.initial,p.superOffset,p.derivedOffset,p.bodyOffset].every(v=>integer(v)&&v>=0&&v<=999)&&
    typeof p.label==='string'&&/^[a-z][a-z0-9-]{0,15}$/.test(p.label))
  return p
}

export function beginDerivedClass(artifact){
  const plan=admitDerived(artifact)
  return {format:'portable-derived-frame/1',plan,request:{id:0,label:plan.label},heap:[]}
}

export function finishDerivedClass(artifact,delivery){
  const p=admitDerived(artifact)
  const {id,value}=record(delivery,['id','value'])
  need(id===0&&integer(value))
  const delta=value+p.superOffset
  const instance={id:0,fields:{[p.base]:p.initial}}
  const f=instance.fields
  f[p.base]+=delta
  f[p.derived]=f[p.base]+p.derivedOffset
  f[p.derived]+=p.bodyOffset
  const trace=['base-field','base-body','derived-field','derived-body']
  let projection=f[p.derived]
  if(p.format===superMethodFormat){
    const proto=[
      {method:p.method,body:'base-method',parent:null},
      {method:p.method,body:'derived-method',parent:0},
    ]
    const call=(start,key,receiver)=>{
      const home=proto[start]
      need(home.method===key)
      trace.push(home.body)
      return home.parent===null?receiver.fields[p.base]:
        call(home.parent,key,receiver)+receiver.fields[p.derived]
    }
    projection=call(1,p.method,instance)
  }
  return {heap:[instance],result:[f[p.base],projection],trace}
}

const privateFormat='portable-private-brand/1'
const privateFixture=`export function run() {
  class A { #x=0; static read(o){return o.#x;} }
  class B { #x=0; static read(o){return o.#x;} }
  const a=new A(), b=new B();
  const out=[A.read(a),B.read(b)];
  try { A.read(b); } catch(error) { out.push(error instanceof TypeError); }
  return out;
}`

// This profile accepts one AST skeleton, with just the two numeric field
// initializer leaves parameterized. No source code is kept in the artifact.
function parseClassFixture(source){
  const file=ts.createSourceFile('portable-class-fixture.mjs',source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)
  need(!file.parseDiagnostics.length)
  return file
}
const expectedPrivateAst=parseClassFixture(privateFixture)

function lowerClassSkeleton(source,expectedAst,arity){
  need(typeof source==='string'&&source.length<=700)
  const file=parseClassFixture(source),initial=[]
  function compare(expected,actual){
    need(expected.kind===actual.kind)
    if(ts.isNumericLiteral(expected)){
      need(textNumber(actual))
      initial.push(Number(actual.text))
      return
    }
    const xs=expected.getChildren(expectedAst), ys=actual.getChildren(file)
    need(xs.length===ys.length)
    if(!xs.length){
      if(ts.isIdentifier(expected)||ts.isPrivateIdentifier(expected))need(expected.text===actual.text)
      return
    }
    for(let i=0;i<xs.length;i++)compare(xs[i],ys[i])
  }
  compare(expectedAst,file)
  need(initial.length===arity)
  return initial
}

export function lowerPrivateClass(source){
  const [first,second]=lowerClassSkeleton(source,expectedPrivateAst,2)
  return Object.freeze({format:privateFormat,first,second})
}

export function runPrivateClass(artifact){
  const p=record(artifact,['format','first','second'])
  need(p.format===privateFormat&&[p.first,p.second].every(v=>integer(v)&&v>=0&&v<=999))
  const heap=[]
  function allocate(brand,value){
    const id=heap.length
    heap.push({id,brand,value})
    return id
  }
  function load(brand,id){
    const instance=heap[id]
    return instance.brand===brand?{kind:'normal',value:instance.value}:{kind:'throw',name:'TypeError'}
  }
  const a=allocate(0,p.first),b=allocate(1,p.second)
  const first=load(0,a),second=load(1,b),wrong=load(0,b)
  // Portable language completion is checked by the admitted catch; profile
  // validation errors above never enter this catch path.
  return {heap,result:[first.value,second.value,wrong.kind==='throw'&&wrong.name==='TypeError']}
}

const privateInheritanceFormat='portable-private-inheritance/1'
const privateInheritanceAst=parseClassFixture(`export function run() {
  class A { #x=0; constructor(n){this.#x=this.#x+n;} read(){return this.#x;} }
  class B extends A { #x=0; constructor(n){super(n+0);this.#x=this.#x+n;} read(){return [super.read(),this.#x];} }
  const o=new B(0);
  return o.read();
}`)

export function lowerPrivateInheritance(source){
  const [base,derived,offset,arg]=lowerClassSkeleton(source,privateInheritanceAst,4)
  return Object.freeze({format:privateInheritanceFormat,base,derived,offset,arg})
}

export function runPrivateInheritance(artifact){
  const p=record(artifact,['format','base','derived','offset','arg'])
  need(p.format===privateInheritanceFormat&&[p.base,p.derived,p.offset,p.arg].every(v=>integer(v)&&v>=0&&v<=999))
  const receiver={id:0,slots:[]}
  const trace=[]
  function initialize(brand,initializer,arg){
    receiver.slots.push({brand,value:initializer})
    trace.push(['initialize',brand])
    const slot=receiver.slots.find(slot=>slot.brand===brand)
    slot.value+=arg
    trace.push(['write',brand,slot.value])
  }
  function get(brand,receiver){
    const slot=receiver.slots.find(slot=>slot.brand===brand)
    need(slot)
    trace.push(['read',brand])
    return slot.value
  }
  // super initializes the base lexical name on this very receiver.
  // Returning from super then installs the distinct derived lexical name.
  initialize(0,p.base,p.arg+p.offset)
  initialize(1,p.derived,p.arg)
  const baseRead=(object)=>get(0,object)
  const derivedRead=(object)=>[baseRead(object),get(1,object)]
  return {heap:[receiver],result:derivedRead(receiver),trace}
}

const staticFormat='portable-class-static/1'
const staticAst=parseClassFixture(`export function run(fail){
  try {
    class A {
      static first=observe(0);
      static { if(fail)throw 0; observe(this.first+0); }
      static second=observe(this.first+0);
      own=observe(0);
      constructor(){observe(this.own+0);}
    }
    const a=new A(),b=new A();
    return a===b;
  } catch(error){return error;}
}`)

export function lowerStaticClass(source){
  const [first,reason,blockOffset,secondOffset,own,ctorOffset]=lowerClassSkeleton(source,staticAst,6)
  return Object.freeze({format:staticFormat,first,reason,blockOffset,secondOffset,own,ctorOffset})
}

export function runStaticClass(artifact,fail){
  const keys=['first','reason','blockOffset','secondOffset','own','ctorOffset']
  const p=record(artifact,['format',...keys])
  need(p.format===staticFormat&&keys.every(k=>integer(p[k])&&p[k]>=0&&p[k]<=999)&&typeof fail==='boolean')
  const trace=[],heap=[]
  const observe=value=>{trace.push(value);return value}
  function define(){
    const constructor={first:observe(p.first)}
    // Static block is executed during definition, not per instance. Its
    // abrupt language completion prevents publication of the binding.
    if(fail)return {kind:'throw',value:p.reason}
    observe(constructor.first+p.blockOffset)
    constructor.second=observe(constructor.first+p.secondOffset)
    return {kind:'normal',value:constructor}
  }
  const completion=define()
  if(completion.kind==='throw')return {result:completion.value,trace,heap,classState:null}
  function construct(){
    const object={id:heap.length,own:observe(p.own)}
    heap.push(object)
    observe(object.own+p.ctorOffset)
    return object.id
  }
  const a=construct(),b=construct()
  return {result:a===b,trace,heap,classState:completion.value}
}
