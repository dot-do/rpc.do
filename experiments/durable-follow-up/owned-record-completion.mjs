// The serialized name is only a relocatable reference to an admitted private
// lexical allocation. Resolving it never allocates or copies an object.
export const ownedRecordCompletionRef=value=>Array.isArray(value)&&value.length===2&&
  value[0]==='owned-throw-record-ref'&&typeof value[1]==='string'&&value[1].length>=1&&value[1].length<=192

export function createOwnedRecordCompletionStore(heap) {
  const cells=new Map(), byIdentity=new WeakMap()
  const publicValue=Object.freeze({kind:'opaque-owned-record'})
  const has=value=>byIdentity.has(value)
  function define(cell,value){
    if(cells.has(cell))throw Error('Duplicate private record allocation')
    const handle=heap.make()
    heap.assignScalar(handle,'value',value,false)
    cells.set(cell,handle)
    byIdentity.set(handle,cell)
    return handle
  }
  function get(ref){
    const handle=ownedRecordCompletionRef(ref)&&cells.get(ref[1])
    if(!handle)throw Error('Inactive private record completion reference')
    return handle
  }
  function project(handle,field){
    if(!has(handle))throw Error('Invalid private record completion receiver')
    if(field==='reference')return ['owned-throw-record-ref',byIdentity.get(handle)]
    if(field==='inspection')return {...publicValue,identity:byIdentity.get(handle)}
    if(field==='public')return publicValue
    if(field==='value')return heap.ownDataDescriptor(handle,'value').value
    throw Error('Private record projection not admitted')
  }
  return {define,get,has,project}
}
