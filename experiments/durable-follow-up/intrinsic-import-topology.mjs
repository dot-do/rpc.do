import { describeIntrinsicDependencyGraph } from './promise-reaction.mjs'

function validDeferredImportOwners(entry,target,owners,reaches){
  if(typeof target!=='string'||owners.size!==3||!owners.has(entry)||reaches(entry,target))return false
  const [left,right]=[...owners].filter(owner=>owner!==entry)
  return reaches(entry,left)&&reaches(entry,right)&&!reaches(left,right)&&!reaches(right,left)
}

// A target leaf can await its own intrinsic; its importers are independent
// static dependencies, followed by one entry-level cached request.
export function validIntrinsicImportJoin(entry,target,owners,awaitOwners,reaches){
  return awaitOwners.size===1&&awaitOwners.has(target)&&validDeferredImportOwners(entry,target,owners,reaches)
}

// The deferred subtree and outer static evaluation cannot share members in
// this adapter. Admit only the serial two-owner subset of the existing
// intrinsic DAG evaluator; it excludes concurrent work after rejection.
export function describeDeferredIntrinsicDag(entry,target,owners,modules,{closedPair=false} = {}){
  if(!Array.isArray(modules))return null
  const byId=new Map(modules.map(m=>[m.url,m]))
  function reachable(start){
    const seen=new Set(),todo=[start]
    while(todo.length){
      const id=todo.pop()
      if(seen.has(id))continue
      const module=byId.get(id)
      if(!module||!Array.isArray(module.requests))return null
      seen.add(id);todo.push(...module.requests)
    }
    return seen
  }
  const entryGraph=reachable(entry), deferred=reachable(target)
  const reaches=(from,to)=>reachable(from)?.has(to)
  if(!entryGraph||!deferred||!validDeferredImportOwners(entry,target,owners,reaches)||
      [...deferred].some(id=>entryGraph.has(id)))return null
  const subtree=modules.filter(m=>deferred.has(m.url))
  const readiness=describeIntrinsicDependencyGraph(target,subtree,{closedPair})
  if(!readiness||(!closedPair&&(readiness.initiallyReady.length!==1||!reaches(readiness.owners[1],readiness.owners[0])))||
      subtree.some(m=>m.steps.some(op=>op[0]==='promise-chain-await'&&op[3].length>2)))return null
  return {target,members:subtree.map(m=>m.url),...readiness}
}

// Validate the union using a virtual validation-only root. The runtime
// never evaluates that root: each requested target starts independently
// against one shared evaluation table and FIFO.
export function describeSharedDeferredIntrinsicDag(entry, requests, modules) {
  if(requests.size!==3||!requests.has(entry))return null
  const early=[...requests].filter(([owner])=>owner!==entry)
  const targets=early.map(([,target])=>target).sort()
  if(new Set(targets).size!==2||!targets.includes(requests.get(entry)))return null
  const byId=new Map(modules.map(m=>[m.url,m]))
  function reachable(start){
    const seen=new Set(),todo=[start]
    while(todo.length){
      const id=todo.pop(), m=byId.get(id)
      if(seen.has(id))continue
      if(!Array.isArray(m?.requests))return null
      seen.add(id);todo.push(...m.requests)
    }
    return seen
  }
  const outer=reachable(entry), graphs=targets.map(reachable)
  const [left,right]=early.map(([owner])=>owner)
  if(!outer||!outer.has(left)||!outer.has(right)||reachable(left)?.has(right)||reachable(right)?.has(left)||
    graphs.some((g,i)=>!g||g.has(targets[1-i])||[...g].some(id=>outer.has(id))))return null
  const [leftRequests,rightRequests]=targets.map(id=>byId.get(id).requests)
  // Both import roots wait on precisely the same dependency. Independent
  // target readiness/early publication is a separate scheduler contract.
  if(leftRequests.length!==1||rightRequests.length!==1||leftRequests[0]!==rightRequests[0])return null
  const subtree=modules.filter(m=>graphs.some(g=>g.has(m.url)))
  const virtual='@deferred-roots'
  const readiness=describeIntrinsicDependencyGraph(virtual,[{url:virtual,requests:targets,steps:[]},...subtree])
  if(!readiness||readiness.initiallyReady.length!==1||
    !graphs.every(g=>readiness.owners.every(owner=>g.has(owner)))||readiness.owners.some(id=>targets.includes(id))||
    subtree.some(m=>m.steps.some(op=>op[0]==='promise-chain-await'&&op[3].length>2)))return null
  return {targets,members:subtree.map(m=>m.url),...readiness}
}

// The eager consumer and the deferred target are independent roots of one
// intrinsic graph. Their common direct dependency and entire lineage are
// shared; the rest of the eager graph cannot request that lineage directly.
export function describeEagerDeferredIntrinsicDag(entry,requests,modules){
  if(requests.size!==2||!requests.has(entry)||new Set(requests.values()).size!==1)return null
  const target=requests.get(entry), requester=[...requests.keys()].find(id=>id!==entry)
  const byId=new Map(modules.map(m=>[m.url,m]))
  const outer=byId.get(entry), sought=byId.get(target)
  if(outer?.requests.length!==2||outer.requests[0]!==requester||
      byId.get(requester)?.requests.length!==0||sought?.requests.length!==1)return null
  const eagerRoot=outer.requests[1], eager=byId.get(eagerRoot)
  if(new Set([entry,requester,target,eagerRoot]).size!==4||eager?.requests.length!==1||
      eager.requests[0]!==sought.requests[0])return null
  const seen=new Set(),todo=[eagerRoot,target]
  while(todo.length){
    const id=todo.pop(), m=byId.get(id)
    if(seen.has(id))continue
    if(!m||id===requester||id===entry)return null
    seen.add(id);todo.push(...m.requests)
  }
  const component=modules.filter(m=>seen.has(m.url))
  const virtual='@eager-deferred-roots'
  const readiness=describeIntrinsicDependencyGraph(virtual,[{url:virtual,requests:[eagerRoot,target],steps:[]},...component])
  if(!readiness||readiness.initiallyReady.length!==1||
      readiness.owners.some(id=>id===eagerRoot||id===target)||
      component.some(m=>m.steps.some(op=>op[0]==='promise-chain-await'&&op[3].length>2)))return null
  return {target,eagerRoot,members:component.map(m=>m.url),...readiness}
}
