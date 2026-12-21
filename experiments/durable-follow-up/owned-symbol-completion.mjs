export const ownedSymbolCompletionRef=value=>Array.isArray(value)&&value.length===2&&
  value[0]==='owned-throw-symbol-ref'&&typeof value[1]==='string'&&value[1].length>=1&&value[1].length<=192
export const boundedThrowSymbolDescription=value=>typeof value==='string'&&/^[A-Za-z0-9 _.-]{0,24}$/.test(value)

// Uses the owned property-key registry itself: the value thrown is the same
// private token that indexes an own slot. A cell label is only relocation data.
export function createOwnedSymbolCompletionStore(propertyKeys){
  const cells=new Map(), owners=new WeakMap()
  const opaque=Object.freeze({kind:'opaque-owned-symbol'})
  const has=value=>owners.has(value)
  function define(cell,description){
    if(cells.has(cell)||!boundedThrowSymbolDescription(description))throw Error('Invalid private Symbol declaration')
    const token=propertyKeys.symbol(description)
    cells.set(cell,token)
    owners.set(token,cell)
    return token
  }
  function get(reference){
    const token=ownedSymbolCompletionRef(reference)&&cells.get(reference[1])
    if(!token)throw Error('Inactive private Symbol reference')
    return token
  }
  function project(token,kind){
    if(!has(token))throw Error('Invalid private Symbol projection')
    if(kind==='reference')return ['owned-throw-symbol-ref',owners.get(token)]
    if(kind==='inspection')return {...opaque,identity:owners.get(token)}
    if(kind==='public')return opaque
    throw Error('Private Symbol projection not admitted')
  }
  return {define,get,project,has}
}
