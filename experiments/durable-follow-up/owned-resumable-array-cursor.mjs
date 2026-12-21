export const cursorGraphFormat='portable-esm-owned-array-continuation/1'
export const cursorEnvelopeFormat='portable-linked-module-owned-array-continuation/1'
export const cursorOps=['owned-cursor-open','owned-cursor-next','owned-cursor-set']
const integer=n=>Number.isSafeInteger(n)&&n>=0&&n<=9999
const scalar=v=>Array.isArray(v)&&v.length===2&&v[0]==='number'&&integer(v[1])
const tuple=(v,n)=>Array.isArray(v)&&v.length===n

// This exact finite slice exposes no Iterator object. Both source and receiver
// derive one private cursor and the reachable live-array reads from the body.
export function describeOwnedArrayContinuation(entry,modules,linked=false){
  if(!Array.isArray(modules)||modules.length!==1)return null
  const m=modules[0], bindings=m?.bindings
  if(m?.url!==entry||!Array.isArray(m.steps)||m.steps.length>16||
    ![m.requests,linked?m.aliases:m.imports,linked?m.namespaces:m.namespaceImports].every(xs=>Array.isArray(xs)&&!xs.length)||
    !Array.isArray(m.exports)||!linked&&(!Array.isArray(bindings)||bindings.some(b=>['Promise','observe'].includes(b?.[0]))||
      m.exports.length||m.effectImports?.length))return null
  const idTag=linked?'cell':'binding', owned=new Map(), nums=new Set()
  let array,cursor,first,second,awaitSite=-1,extended=false
  const newId=id=>typeof id==='string'&&!owned.has(id)&&!nums.has(id)
  for(const [pc,op] of m.steps.entries()){
    if(!Array.isArray(op))return null
    const [tag,id,v,x]=op
    if(tag==='owned-array-def'){
      if(!tuple(op,3)||array||!newId(id)||!Array.isArray(v)||v.length<1||v.length>2||!Array.from(v).every(scalar))return null
      array={id,slots:v.length}
      owned.set(id,'array')
    }else if(tag==='owned-cursor-open'){
      if(!tuple(op,3)||cursor||!newId(id)||v!==array?.id)return null
      cursor={id,array:v,index:0}
      owned.set(id,'cursor')
    }else if(tag==='owned-cursor-next'){
      if(!tuple(op,3)||!newId(id)||v!==cursor?.id||cursor.index>=array.slots)return null
      if(cursor.index===0&&awaitSite<0)first=id
      else if(cursor.index===1&&awaitSite>=0&&extended)second=id
      else return null
      cursor.index++
      nums.add(id)
    }else if(tag==='promise-await'){
      if(!tuple(op,3)||typeof id!=='boolean'||!integer(v)||awaitSite>=0||!first)return null
      awaitSite=pc
    }else if(tag==='owned-cursor-set'){
      if(!tuple(op,4)||id!==array?.id||awaitSite<0||extended||second||v!==cursor?.index||
        v!==array.slots||!scalar(x))return null
      extended=true
      array.slots++
    }else if(tag==='observe'){
      if(!tuple(op,2)||!tuple(id,2)||id[0]!==idTag||!nums.has(id[1]))return null
    }else return null
  }
  const exports=linked?m.exports:bindings.filter(b=>b?.[2]).map(b=>[b[0],b[0]])
  if(!second||exports.length!==1||!tuple(exports[0],2)||exports[0][1]!==second)return null
  return {module:entry,awaitSites:[awaitSite],cursor:cursor.id,array:array.id,nextCount:cursor.index,steps:m.steps.length}
}
