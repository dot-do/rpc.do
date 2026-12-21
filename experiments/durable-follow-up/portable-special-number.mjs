import { groundTagFields } from './ground-scalar-tag.mjs'

// Internal values stay tagged through checkpoint serialization. Comparisons
// and truthiness decode only interned values created by this validated codec.
const byName=new Map()
const byTag=new Map()
for(const [name,number] of [['negative-zero',-0],['nan',NaN],['positive-infinity',Infinity],['negative-infinity',-Infinity]]){
  const tag=Object.freeze({kind:'number-special',value:name})
  byName.set(name,tag)
  byTag.set(tag,number)
}
export const encodeSpecialNumber=value=>[...byTag].find(([,number])=>Object.is(value,number))?.[0]
export const isSpecialNumber=value=>byTag.has(value)
export const decodeSpecialNumber=value=>byTag.has(value)?byTag.get(value):value

function taggedPayload(value,kind,need){
  const fields=groundTagFields(value,['kind','value'])
  need(fields?.kind.value===kind)
  return fields.value.value
}

export function admitSpecialNumber(value,need){
  const payload=taggedPayload(value,'number-special',need)
  need(byName.has(payload))
  return byName.get(payload)
}

const bigintTags=new WeakMap()
export const isTaggedBigInt=value=>bigintTags.has(value)
export const decodeTaggedBigInt=value=>bigintTags.has(value)?bigintTags.get(value):value
export function admitTaggedBigInt(value,need){
  const decimal=taggedPayload(value,'bigint',need)
  need(typeof decimal==='string'&&/^(0|-?[1-9][0-9]{0,47})$/.test(decimal))
  const tag=Object.freeze({kind:'bigint',value:decimal})
  bigintTags.set(tag,BigInt(decimal))
  return tag
}
