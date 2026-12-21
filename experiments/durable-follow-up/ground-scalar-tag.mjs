import { types } from 'node:util'

// Data-only recognition is shared; a profile still controls which exact
// domain and ABI it admits. This never invokes a getter or coerces a value.
export function groundTagFields(value,keys,{plain=true,enumerable=true}={}){
  if(!value||typeof value!=='object'||types.isProxy(value)||
    plain&&![Object.prototype,null].includes(Object.getPrototypeOf(value)))return null
  const fields=Object.getOwnPropertyDescriptors(value)
  return Reflect.ownKeys(fields).length===keys.length&&keys.every(key=>
    Object.hasOwn(fields,key)&&Object.hasOwn(fields[key],'value')&&(!enumerable||fields[key].enumerable))?fields:null
}

export const groundUndefined=Object.freeze({kind:'undefined'})
export const isGroundUndefined=(value,policy)=>groundTagFields(value,['kind'],policy)?.kind.value==='undefined'

export function compareGroundScalars(mode,left,right){
  if(mode==='same-value')return Object.is(left,right)
  if(mode==='strict-equality')return left===right
  throw Error('Unknown ground scalar comparison')
}

export function boundedScalarString(value) {
  if (typeof value !== 'string' || value.length > 64) return false
  for (let i = 0; i < value.length; i++) {
    const unit = value.charCodeAt(i)
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const low = value.charCodeAt(++i)
      if (!(low >= 0xdc00 && low <= 0xdfff)) return false
    } else if (unit >= 0xdc00 && unit <= 0xdfff) return false
  }
  return true
}
