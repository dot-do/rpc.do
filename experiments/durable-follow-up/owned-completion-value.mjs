import { groundUndefined } from './ground-scalar-tag.mjs'
import { admitSpecialNumber, decodeSpecialNumber, encodeSpecialNumber } from './portable-special-number.mjs'
// Standalone data domain for bounded primitive completion values. An
// absent payload and a present JavaScript undefined are never equivalent.
export const isBoundedCompletionPrimitive=(value,exact=false)=>value===undefined||value===null||
  typeof value==='boolean'||exact==='special'&&!!encodeSpecialNumber(value)||Number.isSafeInteger(value)&&value>=0&&value<=9999

const exactNumberTag=(value,profile)=>profile==='special'||profile&&Object.is(value,-0)?encodeSpecialNumber(value):undefined
const admitNumberTag=tag=>admitSpecialNumber(tag,ok=>{if(!ok)throw Error('Invalid exact completion tag')})
const validExactTag=(tag,profile)=>{
  try{return !!exactNumberTag(decodeSpecialNumber(admitNumberTag(tag)),profile)}
  catch{return false}
}

export function encodeCompletionPrimitive(value,exact=false){
  const numberTag=exactNumberTag(value,exact)
  if(numberTag)return ['completion-primitive','number-special',numberTag]
  if(!isBoundedCompletionPrimitive(value))throw Error('Unsupported primitive completion payload')
  const kind=value===null?'null':typeof value
  return kind==='null'||kind==='undefined'?['completion-primitive',kind]:['completion-primitive',kind,value]
}

export function isCompletionPrimitivePayload(payload,exact=false){
  if(!Array.isArray(payload)||payload[0]!=='completion-primitive')return false
  const [,kind,value]=payload
  if(exact&&kind==='number-special')return payload.length===3&&validExactTag(value,exact)
  if(exact&&Object.is(value,-0))return false
  return payload.length===2&&['undefined','null'].includes(kind)||
    payload.length===3&&['boolean','number'].includes(kind)&&typeof value===kind&&isBoundedCompletionPrimitive(value)
}

export function decodeCompletionPrimitive(payload,exact=false){
  if(!isCompletionPrimitivePayload(payload,exact))throw Error('Invalid primitive completion payload')
  return payload[1]==='number-special'?decodeSpecialNumber(admitNumberTag(payload[2])):payload[1]==='null'?null:payload[2]
}

export function inspectCompletionPrimitive(value,exact=false){
  return value===undefined?groundUndefined:exactNumberTag(value,exact)??value
}
