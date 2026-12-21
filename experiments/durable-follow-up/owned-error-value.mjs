// Private identity, separate from the portable data that describes it.
// The same opaque token constructor is used by retained module errors.
export const createOpaqueErrorIdentity=()=>Object.freeze({})
const name=value=>value==='Error'||value==='TypeError'
const message=value=>typeof value==='string'&&/^[A-Za-z0-9 _.-]{1,32}$/.test(value)
const cause=value=>Number.isSafeInteger(value)&&value>=0&&value<=9999
export const validOwnedErrorDescriptor=value=>Array.isArray(value)&&value.length===3&&name(value[0])&&message(value[1])&&cause(value[2])
export const ownedErrorReference=value=>Array.isArray(value)&&value.length===2&&value[0]==='owned-error-ref'&&
  typeof value[1]==='string'&&value[1].length>=1&&value[1].length<=192

export function createOwnedErrorStore(){
  const cells=new Map(), descriptors=new WeakMap()
  function define(cell,descriptor){
    if(cells.has(cell)||!validOwnedErrorDescriptor(descriptor))throw Error('Invalid private Error declaration')
    const identity=createOpaqueErrorIdentity(), [name,message,cause]=descriptor
    cells.set(cell,identity)
    descriptors.set(identity,{cell,name,message,cause})
    return identity
  }
  function get(reference){
    const identity=ownedErrorReference(reference)&&cells.get(reference[1])
    if(!identity)throw Error('Inactive private Error reference')
    return identity
  }
  function project(identity,field){
    const record=descriptors.get(identity)
    if(!record)throw Error('Unknown private Error identity')
    if(field==='name'||field==='cause')return record[field]
    if(field==='reference')return ['owned-error-ref',record.cell]
    if(field==='public')return {kind:'owned-error',name:record.name,cause:record.cause}
    if(field==='inspection')return {kind:'owned-error',identity:record.cell,name:record.name,cause:record.cause}
    throw Error('Private Error projection not admitted')
  }
  return {define,get,project,has:identity=>descriptors.has(identity)}
}
