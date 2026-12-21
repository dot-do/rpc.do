import { openOwnedIterator, validOwnedIterator } from './owned-iterator.mjs'
import { controlCompletion } from './language-completion.mjs'

export const resumableIteratorGraphFormat='portable-esm-owned-custom-iterator-continuation/1'
export const resumableIteratorEnvelopeFormat='portable-linked-module-owned-custom-iterator-continuation/1'
export const resumableIteratorOps=['owned-iterator-def','owned-iterator-for-await-body']
const tuple=(v,n)=>Array.isArray(v)&&v.length===n
const number=n=>Number.isSafeInteger(n)&&n>=0&&n<=9999
const boolSeed=v=>tuple(v,2)&&typeof v[0]==='boolean'&&number(v[1])
const scalar=v=>tuple(v,2)&&v[0]==='number'&&number(v[1])
const operand=v=>scalar(v)||tuple(v,1)&&v[0]==='iteration-value'

// Private deterministic IR check: all normal and abrupt exits are bounded.
// No authored source code or observing host callback runs at admission.
// Open a fresh reducer per prefix to validate close as well as exhaustion.
function finiteNumericIterator(plan,limit){
  if(!validOwnedIterator(plan))return false
  const silent={observe:()=>{},effect:()=>{}}
  try{
    for(let prefix=1;prefix<=limit+1;prefix++){
      const cursor=openOwnedIterator(plan,silent)
      for(let i=0;i<prefix;i++){
        const next=cursor.next()
        if(next.kind==='throw'||next.done)return true
        if(!number(next.value)||i===limit)return false
        if(i===prefix-1)cursor.close(controlCompletion('break'))
      }
    }
  }catch{ return false }
  return false
}

export function describeResumableIterator(entry,modules,linked=false){
  if(!Array.isArray(modules)||modules.length!==1)return null
  const m=modules[0]
  if(m?.url!==entry||!Array.isArray(m.steps)||m.steps.length>12||!Array.isArray(m.exports)||
    ![m.requests,linked?m.aliases:m.imports,linked?m.namespaces:m.namespaceImports].every(xs=>Array.isArray(xs)&&!xs.length)||
    !linked&&(!Array.isArray(m.bindings)||m.bindings.some(b=>['Promise','observe','Symbol','undefined'].includes(b?.[0]))||m.exports.length||m.effectImports?.length))return null
  let iterator,plan,output,loopIndex,bodySite,budget=0,write=false
  const idTag=linked?'cell':'binding'
  function block(body,depth=0){
    if(!Array.isArray(body)||body.length>8||depth>2)return false
    for(const [index,op] of body.entries()){
      if(!Array.isArray(op)||++budget>16)return false
      const [tag,a,b,c,d]=op
      if(tag==='await'){
        if(depth||bodySite!==undefined||!tuple(op,2)||
          !(boolSeed(a)||tuple(a,4)&&a[0]==='if-iteration-equal'&&number(a[1])&&boolSeed(a[2])&&boolSeed(a[3])))return false
        bodySite=index
      }else if(tag==='observe'){
        if(!tuple(op,2)||!operand(a))return false
      }else if(tag==='write-scalar'){
        if(!tuple(op,3)||a!==output||!operand(b))return false
        write=true
      }else if(tag==='if-equal'){
        if(!tuple(op,5)||!operand(a)||!operand(b)||!block(c,depth+1)||!block(d,depth+1))return false
      }else if(!tuple(op,1)||!['break','continue'].includes(tag))return false
    }
    return true
  }
  for(const [pc,op] of m.steps.entries()){
    if(!Array.isArray(op))return null
    const [tag,a,b,c]=op
    if(tag==='owned-iterator-def'){
      if(!tuple(op,3)||iterator||typeof a!=='string'||a===output||!finiteNumericIterator(b,4))return null
      iterator=a;plan=b
    }else if(tag==='init'){
      if(!tuple(op,3)||output||typeof a!=='string'||a===iterator||!scalar(b))return null
      output=a
    }else if(tag==='owned-iterator-for-await-body'){
      if(!tuple(op,4)||loopIndex!==undefined||!iterator||a!==iterator||!output||c!==4||!block(b)||bodySite===undefined||!write)return null
      loopIndex=pc
    }else if(tag==='observe'){
      if(!tuple(op,2)||!(scalar(a)||tuple(a,2)&&a[0]===idTag&&a[1]===output))return null
    }else return null
  }
  const exports=linked?m.exports:m.bindings.filter(b=>b?.[2]).map(b=>[b[0],b[0]])
  if(loopIndex===undefined||exports.length!==1||!tuple(exports[0],2)||exports[0][1]!==output||
    !linked&&!m.bindings.some(b=>b?.[0]===output&&b[1]===true))return null
  return {module:entry,customIterator:true,awaitSites:[loopIndex],loopIndex,bodySite,array:iterator,
    output,counterSeed:plan[0],reactionLimit:4,bodyStatements:budget,steps:m.steps.length}
}

// Adapt the same authored private IteratorRecord used by synchronous
// for-of. The runtime's position is counts of yielded values, not calls.
export function openResumableIterator(plan,ports){
  const iterator=openOwnedIterator(plan,ports)
  let index=0
  return {
    position:()=>index,
    next(){
      const next=iterator.next()
      if(next.kind!=='throw'&&!next.done)index++
      return next
    },
    close:completion=>iterator.close(completion),
  }
}
