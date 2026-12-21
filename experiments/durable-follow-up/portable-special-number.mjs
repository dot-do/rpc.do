import {types} from 'node:util'

// Internal values stay tagged through checkpoint serialization. Comparisons
// and truthiness decode only interned values created by this validated codec.
const byName=new Map()
const byTag=new Map()
for(const [name,number] of [['negative-zero',-0],['nan',NaN],['positive-infinity',Infinity],['negative-infinity',-Infinity]]){
  const tag=Object.freeze({kind:'number-special',value:name})
  byName.set(name,tag)
  byTag.set(tag,number)
}
export const isSpecialNumber=value=>byTag.has(value)
export const decodeSpecialNumber=value=>byTag.has(value)?byTag.get(value):value

export function admitSpecialNumber(value,need){
  need(value&&typeof value==='object'&&!types.isProxy(value)&&
    [Object.prototype,null].includes(Object.getPrototypeOf(value)))
  const fields=Object.getOwnPropertyDescriptors(value),keys=['kind','value']
  need(Reflect.ownKeys(fields).length===keys.length&&keys.every(k=>
    Object.hasOwn(fields,k)&&fields[k].enumerable&&Object.hasOwn(fields[k],'value')))
  need(fields.kind.value==='number-special'&&byName.has(fields.value.value))
  return byName.get(fields.value.value)
}
