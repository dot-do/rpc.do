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
export function describeDeferredIntrinsicDag(entry,target,owners,modules){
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
  const readiness=describeIntrinsicDependencyGraph(target,subtree)
  if(!readiness||readiness.initiallyReady.length!==1||!reaches(readiness.owners[1],readiness.owners[0])||
      subtree.some(m=>m.steps.some(op=>op[0]==='promise-chain-await'&&op[3].length>2)))return null
  return {target,members:subtree.map(m=>m.url),...readiness}
}
