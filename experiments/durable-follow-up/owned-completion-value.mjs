import { boundedScalarString, groundUndefined } from './ground-scalar-tag.mjs'
import { admitTaggedBigInt, decodeTaggedBigInt, admitSpecialNumber, decodeSpecialNumber, encodeSpecialNumber } from './portable-special-number.mjs'
// Standalone data domain for bounded primitive completion values. An
// absent payload and a present JavaScript undefined are never equivalent.
export const isBoundedCompletionPrimitive=(value,exact=false)=>value===undefined||value===null||
  typeof value==='boolean'||['special','ground','record','symbol','union'].includes(exact)&&!!encodeSpecialNumber(value)||
  ['ground','record','symbol','union'].includes(exact)&&(typeof value==='bigint'&&/^(0|-?[1-9][0-9]{0,47})$/.test(String(value))||boundedScalarString(value))||Number.isSafeInteger(value)&&value>=0&&value<=9999

const exactNumberTag=(value,profile)=>['special','ground','record','symbol','union'].includes(profile)||profile&&Object.is(value,-0)?encodeSpecialNumber(value):undefined
const admitNumberTag=tag=>admitSpecialNumber(tag,ok=>{if(!ok)throw Error('Invalid exact completion tag')})
const admitBigIntTag=tag=>admitTaggedBigInt(tag,ok=>{if(!ok)throw Error('Invalid BigInt completion tag')})
const bigintTag=value=>admitBigIntTag({kind:'bigint',value:String(value)})
const validBigIntTag=tag=>{try{admitBigIntTag(tag);return true}catch{return false}}
const validExactTag=(tag,profile)=>{
  try{return !!exactNumberTag(decodeSpecialNumber(admitNumberTag(tag)),profile)}
  catch{return false}
}

export function encodeCompletionPrimitive(value,exact=false){
  const numberTag=exactNumberTag(value,exact)
  if(numberTag)return ['completion-primitive','number-special',numberTag]
  if(['ground','record','symbol','union'].includes(exact)&&typeof value==='bigint')return ['completion-primitive','bigint',bigintTag(value)]
  if(!isBoundedCompletionPrimitive(value,exact))throw Error('Unsupported primitive completion payload')
  const kind=value===null?'null':typeof value
  return kind==='null'||kind==='undefined'?['completion-primitive',kind]:['completion-primitive',kind,value]
}

export function isCompletionPrimitivePayload(payload,exact=false){
  if(!Array.isArray(payload)||payload[0]!=='completion-primitive')return false
  const [,kind,value]=payload
  if(exact&&kind==='number-special')return payload.length===3&&validExactTag(value,exact)
  if(['ground','record','symbol','union'].includes(exact)&&kind==='bigint')return payload.length===3&&validBigIntTag(value)
  if(['ground','record','symbol','union'].includes(exact)&&kind==='string')return payload.length===3&&boundedScalarString(value)
  if(exact&&Object.is(value,-0))return false
  return payload.length===2&&['undefined','null'].includes(kind)||
    payload.length===3&&['boolean','number'].includes(kind)&&typeof value===kind&&isBoundedCompletionPrimitive(value)
}

export function decodeCompletionPrimitive(payload,exact=false){
  if(!isCompletionPrimitivePayload(payload,exact))throw Error('Invalid primitive completion payload')
  if(payload[1]==='bigint')return decodeTaggedBigInt(admitBigIntTag(payload[2]))
  return payload[1]==='number-special'?decodeSpecialNumber(admitNumberTag(payload[2])):payload[1]==='null'?null:payload[2]
}

export function inspectCompletionPrimitive(value,exact=false){
  if(['ground','record','symbol','union'].includes(exact)&&typeof value==='bigint')return bigintTag(value)
  return value===undefined?groundUndefined:exactNumberTag(value,exact)??value
}
