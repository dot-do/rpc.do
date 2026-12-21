import ts from 'typescript'
import {types} from 'node:util'

const format='portable-byte-view/1'
const need=ok=>{if(!ok)throw Error('Outside the portable byte-view profile')}
const int=x=>Number.isSafeInteger(x)&&!Object.is(x,-0)
const index=x=>int(x)&&x>=0&&x<=64
const number=x=>int(x)&&Math.abs(x)<=9999
function parse(source){
  const file=ts.createSourceFile('byte-view.mjs',source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)
  need(!file.parseDiagnostics.length)
  return file
}
const grammar=parse(`export function run(){
  const buffer=new ArrayBuffer(0), whole=new Uint8Array(buffer), sub=new Uint8Array(buffer,0,0);
  whole[0]=0;
  sub[0]=0;
  sub[0]=0;
  return [whole[0],whole[0],whole[0],sub[0],sub[0],sub[0],sub.byteOffset,sub.length];
}`)
export function lowerByteView(source){
  need(typeof source==='string'&&source.length<=700)
  const file=parse(source),numbers=[]
  function compare(want,got){
    if(ts.isNumericLiteral(want)){
      const spelling=got.getText(file)
      need(/^-?(0|[1-9][0-9]{0,3})$/.test(spelling)&&spelling!=='-0')
      numbers.push(Number(spelling))
      return
    }
    need(want.kind===got.kind)
    if(ts.isIdentifier(want))need(want.text===got.text)
    const a=want.getChildren(grammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(grammar,file)
  const [length,offset,size,i0,v0,i1,v1,i2,v2,...reads]=numbers
  return admit({format,length,offset,size,writes:[[i0,v0],[i1,v1],[i2,v2]],reads})
}

function fields(value,keys){
  need(value&&typeof value==='object'&&!types.isProxy(value))
  const d=Object.getOwnPropertyDescriptors(value)
  need(Reflect.ownKeys(d).length===keys.length&&keys.every(k=>d[k]&&Object.hasOwn(d[k],'value')))
  return keys.map(k=>d[k].value)
}
function array(value,count){
  need(Array.isArray(value)&&!types.isProxy(value)&&value.length===count)
  return fields(value,['length',...Array.from({length:count},(_,i)=>String(i))]).slice(1)
}
function admit(artifact){
  need(artifact&&typeof artifact==='object'&&!types.isProxy(artifact)&&
    [Object.prototype,null].includes(Object.getPrototypeOf(artifact)))
  const [version,length,offset,size,writes,reads]=fields(artifact,['format','length','offset','size','writes','reads'])
  need(version===format&&[length,offset,size].every(index)&&length<=32&&offset+size<=length)
  const typedWrites=array(writes,3).map(row=>{
    const [k,v]=array(row,2)
    need(index(k)&&number(v))
    return [k,v]
  })
  const typedReads=array(reads,6)
  need(typedReads.every(index))
  return {format,length,offset,size,writes:typedWrites,reads:typedReads}
}

const wrap=(value,base)=>((value%base)+base)%base
function backing(plan){
  const bytes=Array(plan.length).fill(0)
  const views=[{offset:0,length:plan.length},{offset:plan.offset,length:plan.size}]
  return {
    bytes,views,
    put(view,key,value){if(key<view.length)bytes[view.offset+key]=wrap(value,256)},
    get(view,key){return key<view.length?bytes[view.offset+key]:{kind:'undefined'}},
  }
}
export function runByteView(artifact){
  const plan=admit(artifact)
  const {bytes,views,put,get}=backing(plan)
  plan.writes.forEach(([key,value],i)=>put(views[i===0?0:1],key,value))
  const result=plan.reads.map((key,i)=>get(views[i<3?0:1],key))
  return {bytes,result:[...result,views[1].offset,views[1].length]}
}

const dataViewFormat='portable-data-view/1'
const dataGrammar=parse(`export function run(){
  const buffer=new ArrayBuffer(0), whole=new Uint8Array(buffer), view=new DataView(buffer,0,0);
  view.setUint16(0,0,true);
  const little=view.getUint16(0,true),big=view.getUint16(0,false);
  let readFailed=false,writeFailed=false;
  try{view.getUint16(0,false);}catch(error){readFailed=error instanceof RangeError;}
  try{view.setUint16(0,0,false);}catch(error){writeFailed=error instanceof RangeError;}
  return [little,big,whole[0],whole[0],whole[0],readFailed,writeFailed,view.byteOffset,view.byteLength];
}`)

export function lowerDataView(source){
  need(typeof source==='string'&&source.length<=1000)
  const file=parse(source),numbers=[],endian=[]
  function compare(want,got){
    if(ts.isNumericLiteral(want)){
      const spelling=got.getText(file)
      need(/^-?(0|[1-9][0-9]{0,5})$/.test(spelling)&&spelling!=='-0')
      numbers.push(Number(spelling))
      return
    }
    if((want.kind===ts.SyntaxKind.TrueKeyword||want.kind===ts.SyntaxKind.FalseKeyword)&&ts.isCallExpression(want.parent)){
      need([ts.SyntaxKind.TrueKeyword,ts.SyntaxKind.FalseKeyword].includes(got.kind))
      endian.push(got.kind===ts.SyntaxKind.TrueKeyword)
      return
    }
    need(want.kind===got.kind)
    if(ts.isIdentifier(want))need(want.text===got.text)
    const a=want.getChildren(dataGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(dataGrammar,file)
  const [length,offset,size,put,value,first,second,checkedRead,checkedWrite,checkedValue,...reads]=numbers
  const [e0,e1,e2,e3,e4]=endian
  return admitDataView({format:dataViewFormat,length,offset,size,write:[put,value,e0],
    pair:[[first,e1],[second,e2]],checkedRead:[checkedRead,e3],checkedWrite:[checkedWrite,checkedValue,e4],reads})
}

function admitDataView(artifact){
  need(artifact&&typeof artifact==='object'&&!types.isProxy(artifact)&&
    [Object.prototype,null].includes(Object.getPrototypeOf(artifact)))
  const [version,length,offset,size,write,pair,checkedRead,checkedWrite,reads]=fields(artifact,
    ['format','length','offset','size','write','pair','checkedRead','checkedWrite','reads'])
  need(version===dataViewFormat&&[length,offset,size].every(index)&&length<=32&&offset+size<=length)
  function get(raw){
    const [key,little]=array(raw,2)
    need(index(key)&&typeof little==='boolean')
    return [key,little]
  }
  function put(raw){
    const [key,value,little]=array(raw,3)
    need(index(key)&&int(value)&&Math.abs(value)<=999999&&typeof little==='boolean')
    return [key,value,little]
  }
  const firstWrite=put(write),pairReads=array(pair,2).map(get)
  // The initial write/reads are outside the source catch; admit only in-bounds ones.
  need([firstWrite,...pairReads].every(row=>row[0]+2<=size))
  const byteReads=array(reads,3)
  need(byteReads.every(index))
  return {format:dataViewFormat,length,offset,size,write:firstWrite,pair:pairReads,
    checkedRead:get(checkedRead),checkedWrite:put(checkedWrite),reads:byteReads}
}

export function runDataView(artifact){
  const p=admitDataView(artifact),{bytes,views,get}=backing(p)
  const [whole,view]=views
  const fail={kind:'throw',name:'RangeError'}
  function read([key,little]){
    if(key+2>view.length)return fail
    const a=bytes[view.offset+key],b=bytes[view.offset+key+1]
    return {kind:'normal',value:little?b*256+a:a*256+b}
  }
  function write([key,value,little]){
    if(key+2>view.length)return fail
    const n=wrap(value,65536),lo=n%256,hi=Math.floor(n/256)
    bytes[view.offset+key]=little?lo:hi
    bytes[view.offset+key+1]=little?hi:lo
    return {kind:'normal'}
  }
  write(p.write)
  const [first,second]=p.pair.map(args=>read(args).value)
  const readFailed=read(p.checkedRead).kind==='throw',writeFailed=write(p.checkedWrite).kind==='throw'
  return {bytes,result:[first,second,...p.reads.map(key=>get(whole,key)),readFailed,writeFailed,view.offset,view.length]}
}

const resizableFormat='portable-resizable-view/1'
const resizableGrammar=parse(`export function run(){
  const buffer=new ArrayBuffer(0,{maxByteLength:0});
  const whole=new Uint8Array(buffer),fixed=new Uint8Array(buffer,0,0),tracking=new Uint8Array(buffer,0);
  whole[0]=0;whole[0]=0;
  const before=[fixed.length,fixed.byteOffset,fixed[0],tracking.length,tracking[0]];
  buffer.resize(0);
  const shrunk=[fixed.length,fixed.byteOffset,fixed[0],tracking.length,tracking[0]];
  fixed[0]=0;tracking[0]=0;
  buffer.resize(0);
  return [before,shrunk,[fixed.length,fixed.byteOffset,fixed[0],fixed[0],tracking.length,tracking[0],tracking[0]]];
}`)

export function lowerResizableView(source){
  need(typeof source==='string'&&source.length<=1100)
  const file=parse(source),numbers=[]
  function compare(want,got){
    if(ts.isNumericLiteral(want)){
      const token=got.getText(file)
      need(/^-?(0|[1-9][0-9]{0,3})$/.test(token)&&token!=='-0')
      numbers.push(Number(token))
      return
    }
    need(want.kind===got.kind)
    if(ts.isIdentifier(want))need(want.text===got.text)
    const a=want.getChildren(resizableGrammar),b=got.getChildren(file)
    need(a.length===b.length)
    for(let i=0;i<a.length;i++)compare(a[i],b[i])
  }
  compare(resizableGrammar,file)
  const [length,max,offset,size,tracking,a,av,b,bv,f0,t0,shrink,f1,t1,x,xv,y,yv,grow,f2,f3,t2,t3]=numbers
  return admitResizable({format:resizableFormat,length,max,offset,size,tracking,shrink,grow,
    initialWrites:[[a,av],[b,bv]],middleWrites:[[x,xv],[y,yv]],reads:[[f0,t0],[f1,t1],[f2,f3,t2,t3]]})
}

function admitResizable(artifact){
  need(artifact&&typeof artifact==='object'&&!types.isProxy(artifact)&&
    [Object.prototype,null].includes(Object.getPrototypeOf(artifact)))
  const [version,length,max,offset,size,tracking,shrink,grow,initialWrites,middleWrites,reads]=fields(artifact,
    ['format','length','max','offset','size','tracking','shrink','grow','initialWrites','middleWrites','reads'])
  need(version===resizableFormat&&[length,max,offset,size,tracking,shrink,grow].every(index)&&max<=32&&length<=max&&
    offset+size<=length&&tracking<=length&&shrink<=length&&grow>=shrink&&grow<=max)
  const writes=rows=>array(rows,2).map(row=>{
    const [key,value]=array(row,2)
    need(index(key)&&number(value))
    return [key,value]
  })
  const samples=array(reads,3).map((row,i)=>{
    const keys=array(row,i===2?4:2)
    need(keys.every(index))
    return keys
  })
  return {format:resizableFormat,length,max,offset,size,tracking,shrink,grow,initialWrites:writes(initialWrites),
    middleWrites:writes(middleWrites),reads:samples}
}

export function runResizableView(artifact){
  const p=admitResizable(artifact)
  const {bytes,put,get}=backing(p)
  const whole=()=>({offset:0,length:bytes.length})
  const fixed=()=>p.offset+p.size<=bytes.length?{offset:p.offset,length:p.size}:{offset:0,length:0}
  const tracking=()=>p.tracking<=bytes.length?{offset:p.tracking,length:bytes.length-p.tracking}:{offset:0,length:0}
  function resize(size){
    const old=bytes.length
    bytes.length=size
    if(size>old)bytes.fill(0,old)
  }
  function sample([f,t]){
    const a=fixed(),b=tracking()
    return [a.length,a.offset,get(a,f),b.length,get(b,t)]
  }
  for(const [key,value] of p.initialWrites)put(whole(),key,value)
  const before=sample(p.reads[0])
  resize(p.shrink)
  const shrunk=sample(p.reads[1])
  const [[fixedKey,fixedValue],[trackingKey,trackingValue]]=p.middleWrites
  put(fixed(),fixedKey,fixedValue)
  put(tracking(),trackingKey,trackingValue)
  resize(p.grow)
  const [f0,f1,t0,t1]=p.reads[2],a=fixed(),b=tracking()
  const grown=[a.length,a.offset,get(a,f0),get(a,f1),b.length,get(b,t0),get(b,t1)]
  return {bytes,result:[before,shrunk,grown]}
}
