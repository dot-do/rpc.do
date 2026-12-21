// Intentional intersection of two already bounded owned evaluators.
// Derive role and finite cost from the complete operation list, not from
// a source declaration, sender sidecar, or combined feature bitmask.
const integer=n=>Number.isSafeInteger(n)&&n>=0&&n<=9999
const numeric=v=>Array.isArray(v)&&v.length===2&&v[0]==='number'&&integer(v[1])
const opCount=(ops,tag)=>ops.filter(op=>op[0]===tag).length
function scalarDefaultTree(node,depth=0){
  if(depth>8||!Array.isArray(node))return false
  if(numeric(node))return true
  if(node[0]==='parameter')return node.length===2&&[0,1].includes(node[1])
  if(node[0]==='arguments-length')return node.length===1
  return node[0]==='add'&&node.length===3&&scalarDefaultTree(node[1],depth+1)&&scalarDefaultTree(node[2],depth+1)
}

export function describeOwnedClassArrayComposition(entry,modules,linked=false){
  if(!Array.isArray(modules)||modules.length!==2)return null
  const consumer=modules.find(m=>m?.url===entry), provider=modules.find(m=>m?.url!==entry)
  if(!consumer||!provider||!Array.isArray(consumer.requests)||consumer.requests.length!==1||
      consumer.requests[0]!==provider.url||!Array.isArray(provider.requests)||provider.requests.length)return null
  const shape=m=>Array.isArray(m.steps)&&m.steps.length>0&&m.steps.every(op=>Array.isArray(op)&&typeof op[0]==='string')&&
    Array.isArray(linked?m.namespaces:m.namespaceImports)&&(linked?m.namespaces:m.namespaceImports).length===0&&
    Array.isArray(m.exports)
  if(!shape(consumer)||!shape(provider)||consumer.steps.length+provider.steps.length>30)return null
  const val=(op)=>op[op[0]==='init'?2:1]
  const imports=linked?consumer.aliases:consumer.imports
  const exportedDefinitions=m=>new Map(linked?m.exports:(m.bindings??[]).filter(b=>b?.[2]).map(b=>[b[0],b[0]]))
  if(!Array.isArray(imports)||!imports.length||imports.length>4||!Array.isArray(linked?provider.aliases:provider.imports)||
    (linked?provider.aliases:provider.imports).length||!linked&&
    (consumer.exports.length||provider.exports.length||consumer.effectImports?.length||provider.effectImports?.length))return null
  const exportedProvider=exportedDefinitions(provider), exportedConsumer=exportedDefinitions(consumer)
  const scalarProvider=new Set(provider.steps.filter(op=>op[0]==='init').map(op=>op[1]))
  const scalarConsumer=new Set(consumer.steps.filter(op=>op[0]==='init').map(op=>op[1]))
  if(!exportedProvider.size||!exportedConsumer.size||[...exportedProvider.values()].some(id=>!scalarProvider.has(id))||
    [...exportedConsumer.values()].some(id=>!scalarConsumer.has(id)))return null
  const imported=new Set()
  for(const route of imports){
    if(!Array.isArray(route)||(linked?
      route.length!==2||![...exportedProvider.values()].includes(route[1]):
      route.length!==3||route[0]!==provider.url||!exportedProvider.has(route[1])))return null
    imported.add(route[linked?1:2])
  }
  const classes=new Set(provider.steps.filter(op=>op[0]==='owned-class-def').map(op=>op[1]))
  const instances=new Set(provider.steps.filter(op=>op[0]==='owned-class-construct').map(op=>op[1]))
  const arrays=new Set(consumer.steps.filter(op=>op[0]==='owned-array-def').map(op=>op[1]))
  const functions=new Set(consumer.steps.filter(op=>op[0]==='owned-record-def').map(op=>op[1]))
  if(classes.size!==1||opCount(provider.steps,'owned-class-def')!==1||!instances.size||instances.size>4||
      !arrays.size||arrays.size>8||functions.size!==1||opCount(consumer.steps,'owned-record-def')!==1)return null
  let classCalls=0,spreadCalls=0,arraySlots=0,scalarJoins=0
  for(const op of provider.steps){
    if(op[0]==='owned-class-def')continue // Independently validated by existing Construct/body rules.
    if(op[0]==='owned-class-construct'){if(!classes.has(op[2])||!integer(op[3]))return null;continue}
    if(!['init','observe'].includes(op[0]))return null
    const operand=val(op)
    if(numeric(operand))continue
    if(!Array.isArray(operand)||operand[0]!=='owned-member-call'||!instances.has(operand[1])||
      !Array.isArray(operand[3])||operand[3].length>2||!Array.from(operand[3]).every(numeric))return null
    classCalls++
  }
  for(const op of consumer.steps){
    if(op[0]==='owned-record-def'){
      const body=op[3]
      if(op[2]!=='ordinary'||!Array.isArray(body)||body.length!==5||body[0]!=='bounded-ordinary-expression'||
        body[2]!=='owned-default-pair'||![body[1],body[3],body[4]].every(b=>scalarDefaultTree(b)))return null
      continue
    }
    if(op[0]==='owned-array-def'){
      const elements=op[2]
      if(!Array.isArray(elements)||!Array.from(elements).every(v=>numeric(v)||Array.isArray(v)&&v.length===1&&['hole','owned-undefined'].includes(v[0])))return null
      arraySlots+=elements.length
      continue
    }
    if(!['init','observe'].includes(op[0]))return null
    const operand=val(op)
    if(numeric(operand))continue
    if(Array.isArray(operand)&&operand.length===2&&operand[0]===(linked?'cell':'binding')&&imported.has(operand[1])){
      scalarJoins++
      continue
    }
    if(!Array.isArray(operand)||operand.length!==3||operand[0]!=='owned-spread-call'||!functions.has(operand[1])||
      !Array.isArray(operand[2])||operand[2].length!==1||!Array.isArray(operand[2][0])||
      operand[2][0].length!==2||operand[2][0][0]!=='owned-array-spread'||!arrays.has(operand[2][0][1]))return null
    spreadCalls++
  }
  if(!scalarJoins||!classCalls||classCalls>8||!spreadCalls||spreadCalls>8||arraySlots>24)return null
  return {provider:provider.url,consumer:consumer.url,classes:1,instances:instances.size,classCalls,
    arrays:arrays.size,arraySlots,spreadCalls,scalarJoins,steps:consumer.steps.length+provider.steps.length}
}
