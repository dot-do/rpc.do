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

// A separate successor to the original two-role graph. Within one module,
// the same private heap admits independently typed lifetimes. A numeric
// class slot can be an ordered argument of an array-spread/default call,
// without adding any inter-module route for the receiver or callable.
export function describeOwnedLocalClassArrayComposition(entry,modules,linked=false,provider=null,constructorImport=false,resumable=0){
  if(!Array.isArray(modules)||modules.length!==1)return null
  const m=modules[0],{steps,exports}=m??{}
  const empty=value=>Array.isArray(value)&&value.length===0
  if(m?.url!==entry||!Array.isArray(steps)||steps.length<1||steps.length>30||
     !empty(linked?m.namespaces:m.namespaceImports)||!Array.isArray(exports)||!linked&&(!empty(exports)||!empty(m.effectImports)))return null
  const routes=linked?m.aliases:m.imports
  if(provider){
    if(!Array.isArray(m.requests)||m.requests.length!==1||m.requests[0]!==provider.module||!Array.isArray(routes)||routes.length!==1)return null
    const route=routes[0]
    if(!Array.isArray(route)||(linked?route.length!==2||route[1]!==provider.cell:
      route.length!==3||route[0]!==provider.module||route[1]!==provider.export))return null
  }else if(!empty(m.requests)||!empty(routes))return null
  const cells=new Map()
  const counts={classes:0,instances:0,arrays:0,arraySlots:0,classCalls:0,spreadCalls:0,classArgumentReads:0,steps:steps.length}
  const record=(cell,kind,length)=>{
    if(typeof cell!=='string'||cells.has(cell))return false
    cells.set(cell,{kind,length})
    return true
  }
  const typed=(cell,kind)=>cells.get(cell)?.kind===kind
  let scalarJoins=0,constructorScalarReads=0,postAwaitWrites=0,postAwaitReads=0
  const awaitSites=[]
  const earlyInstances=new Set(),earlyArrays=new Set()
  let retainedFinalSpread=false
  const classShapes=new Map(), instanceShapes=new Map()
  // The scheduler's current body callback models scalar values or TDZ, not
  // arbitrary abrupt owned operations. This slice admits only initialized
  // numeric own fields and bounded arithmetic methods.
  const methodTree=(node,key,arity,depth=0)=>depth<=8&&Array.isArray(node)&&(
    numeric(node)||node.length===2&&(
      node[0]==='receiver-read'&&node[1]===key||
      node[0]==='parameter'&&Number.isInteger(node[1])&&node[1]>=0&&node[1]<arity)||
    node[0]==='add'&&node.length===3&&methodTree(node[1],key,arity,depth+1)&&methodTree(node[2],key,arity,depth+1))

  if(resumable&&(m.bindings??[]).some(b=>b?.[0]==='Promise'))return null
  if(provider)record(routes[0][linked?1:2],'imported-scalar')
  for(const [index,op] of steps.entries()){
    if(!Array.isArray(op)||typeof op[0]!=='string')return null
    const [tag,cell,value]=op
    if(tag==='owned-class-def'){
      if(!record(cell,'class')||++counts.classes>2)return null
      if(resumable){
        const body=value?.[1],write=body?.[1],methods=op[3],key=write?.[1]
        if(body?.[0]!=='block'||body.length!==3||write?.[0]!=='receiver-set'||write.length!==3||
          typeof key!=='string'||write[2]?.[0]!=='argument'||write[2].length!==1||
          !numeric(body[2])||!Array.isArray(methods)||!methods.length||methods.length>4)return null
        const arities=new Map()
        for(const [name,fn] of methods){
          const arity=fn?.[2]??1
          if(name===key||arities.has(name)||![1,2].includes(arity)||!methodTree(fn?.[1],key,arity))return null
          arities.set(name,arity)
        }
        classShapes.set(cell,{key,arities})
      }
    }else if(tag==='owned-class-construct'){
      const arg=op[3]
      const fromImport=constructorImport&&Array.isArray(arg)&&arg.length===2&&arg[0]===(linked?'cell':'binding')&&typed(arg[1],'imported-scalar')
      if(!typed(value,'class')||(!integer(arg)&&!fromImport)||!record(cell,'instance')||++counts.instances>4)return null
      if(fromImport){constructorScalarReads++;scalarJoins++}
      if(!awaitSites.length)earlyInstances.add(cell)
      if(resumable)instanceShapes.set(cell,classShapes.get(value))
    }else if(resumable&&tag==='promise-await'){
      if(awaitSites.length>=resumable||op.length!==3||typeof cell!=='boolean'||!integer(value)||!earlyInstances.size)return null
      awaitSites.push(index)
    }else if(resumable&&tag==='owned-set-effect'){
      if(!awaitSites.length||op.length!==2||!Array.isArray(cell)||cell.length!==4||cell[0]!=='owned-set'||
        !earlyInstances.has(cell[1])||instanceShapes.get(cell[1])?.key!==cell[2]||!numeric(cell[3])||++postAwaitWrites>4)return null
    }else if(tag==='owned-record-def'){
      const body=op[3]
      if(value!=='ordinary'||!Array.isArray(body)||body.length!==5||body[0]!=='bounded-ordinary-expression'||
         body[2]!=='owned-default-pair'||![body[1],body[3],body[4]].every(b=>scalarDefaultTree(b))||!record(cell,'default-callable'))return null
    }else if(tag==='owned-array-def'){
      if(!Array.isArray(value)||++counts.arrays>8)return null
      let size=0
      for(const el of value){
        if(numeric(el)||Array.isArray(el)&&el.length===1&&['hole','owned-undefined'].includes(el[0]))size++
        else if(Array.isArray(el)&&el.length===2&&el[0]==='owned-array-spread'&&typed(el[1],'array'))size+=cells.get(el[1]).length
        else return null
      }
      counts.arraySlots+=size
      if(size>8||counts.arraySlots>24||!record(cell,'array',size))return null
      if(!awaitSites.length)earlyArrays.add(cell)
    }else if(tag==='init'||tag==='observe'){
      const operand=tag==='init'?value:cell
      if(!Array.isArray(operand))return null
      const [kind,owner,member,args]=operand
      if(!numeric(operand)){
        if(kind===(linked?'cell':'binding')&&operand.length===2&&typed(owner,'imported-scalar')){
          scalarJoins++
        }else if(kind===(linked?'cell':'binding')&&operand.length===2&&typed(owner,'scalar')){
          // A scalar result may be observed or copied after initialization.
        }else if(kind==='owned-member-call'&&operand.length===4&&typed(owner,'instance')&&Array.isArray(args)&&
          args.length<=2&&Array.from(args).every(numeric)){
          if(++counts.classCalls>8||resumable&&instanceShapes.get(owner)?.arities.get(member)!==args.length)return null
        }else if(kind==='owned-spread-call'&&operand.length===3&&typed(owner,'default-callable')&&
          Array.isArray(member)&&member.length>=1&&member.length<=2&&member.some(a=>a?.[0]==='owned-array-spread')){
          if(++counts.spreadCalls>8)return null
          let width=0, retainedArray=false, retainedReceiver=false
          for(const arg of member){
            if(numeric(arg))width++
            else if(Array.isArray(arg)&&arg.length===2&&arg[0]==='owned-array-spread'&&typed(arg[1],'array')){
              width+=cells.get(arg[1]).length
              retainedArray||=earlyArrays.has(arg[1])
            }
            else if(Array.isArray(arg)&&arg.length===3&&arg[0]==='owned-property'&&typed(arg[1],'instance')){
              if(resumable&&instanceShapes.get(arg[1])?.key!==arg[2])return null
              counts.classArgumentReads++;width++
              if(awaitSites.length&&earlyInstances.has(arg[1])){postAwaitReads++;retainedReceiver=true}
            }else return null
          }
          if(width>2)return null
          if(awaitSites.length===resumable&&retainedArray&&retainedReceiver)retainedFinalSpread=true
        }else return null
      }
      if(tag==='init'&&!record(cell,'scalar'))return null
    }else return null
  }
  const exported=linked?exports.map(pair=>pair?.[1]):m.bindings?.filter(b=>b?.[2]).map(b=>b[0])
  if(!Array.isArray(exported)||!exported.length||exported.some(id=>!typed(id,'scalar'))||
     !counts.classCalls||!counts.classArgumentReads||!counts.instances||!counts.arrays)return null
  if(provider&&!scalarJoins||constructorImport&&!constructorScalarReads)return null
  if(resumable&&(awaitSites.length!==resumable||!postAwaitWrites||!postAwaitReads||resumable>1&&!retainedFinalSpread))return null
  return {module:entry,...counts,...(resumable?{...(resumable===1?{awaitSite:awaitSites[0]}:{awaitSites}),postAwaitWrites,postAwaitReads}:{}),...(provider?{scalarJoins}: {}),...(constructorImport?{constructorScalarReads}:{})}
}

export function describeOwnedIntrinsicClassArrayComposition(entry,modules,linked=false,constructorImport=false){
  if(!Array.isArray(modules)||modules.length!==2)return null
  const consumer=modules.find(m=>m?.url===entry),provider=modules.find(m=>m?.url!==entry)
  const empty=x=>Array.isArray(x)&&x.length===0
  if(!consumer||!provider||!empty(provider.requests)||!empty(linked?provider.aliases:provider.imports)||
      !empty(linked?provider.namespaces:provider.namespaceImports)||!linked&&(!empty(provider.effectImports)||!empty(provider.exports))||
      !Array.isArray(provider.steps)||provider.steps.length>8)return null
  const exported=linked?provider.exports:provider.bindings?.filter(b=>b?.[2]).map(b=>[b[0],b[0]])
  if(!Array.isArray(exported)||exported.length!==1||!Array.isArray(exported[0])||exported[0].length!==2)return null
  const [name,cell]=exported[0]
  let awaits=0,inits=0
  for(const op of provider.steps){
    if(!Array.isArray(op))return null
    if(op[0]==='observe'&&op.length===2&&numeric(op[1]))continue
    if(op[0]==='promise-await'&&op.length===3&&typeof op[1]==='boolean'&&integer(op[2])&&++awaits===1)continue
    if(op[0]==='init'&&op.length===3&&op[1]===cell&&numeric(op[2])&&awaits===1&&++inits===1)continue
    return null
  }
  if(awaits!==1||inits!==1)return null
  const asyncProvider={module:provider.url,export:name,cell}
  const owned=describeOwnedLocalClassArrayComposition(entry,[consumer],linked,asyncProvider,constructorImport)
  return owned&&owned.steps+provider.steps.length<=34?{...owned,asyncProvider,providerSteps:provider.steps.length}:null
}
