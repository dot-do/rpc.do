import { groundUndefined } from './ground-scalar-tag.mjs'
import { admitSpecialNumber, decodeSpecialNumber } from './portable-special-number.mjs'
// Standalone data domain for bounded primitive completion values. An
// absent payload and a present JavaScript undefined are never equivalent.
export const isBoundedCompletionPrimitive=value=>value===undefined||value===null||
  typeof value==='boolean'||Number.isSafeInteger(value)&&value>=0&&value<=9999

const exactNegativeZero=()=>admitSpecialNumber({kind:'number-special',value:'negative-zero'},ok=>{
  if(!ok)throw Error('Unsupported special completion number')
})
const taggedNegativeZero=tag=>{
  try{
    const admitted=admitSpecialNumber(tag,ok=>{if(!ok)throw Error('Invalid exact completion tag')})
    return Object.is(decodeSpecialNumber(admitted),-0)
  }catch{return false}
}

export function encodeCompletionPrimitive(value,exact=false){
  if(exact&&Object.is(value,-0))return ['completion-primitive','number-special',exactNegativeZero()]
  if(!isBoundedCompletionPrimitive(value))throw Error('Unsupported primitive completion payload')
  const kind=value===null?'null':typeof value
  return kind==='null'||kind==='undefined'?['completion-primitive',kind]:['completion-primitive',kind,value]
}

export function isCompletionPrimitivePayload(payload,exact=false){
  if(!Array.isArray(payload)||payload[0]!=='completion-primitive')return false
  const [,kind,value]=payload
  if(exact&&kind==='number-special')return payload.length===3&&taggedNegativeZero(value)
  if(exact&&Object.is(value,-0))return false
  return payload.length===2&&['undefined','null'].includes(kind)||
    payload.length===3&&['boolean','number'].includes(kind)&&typeof value===kind&&isBoundedCompletionPrimitive(value)
}

export function decodeCompletionPrimitive(payload,exact=false){
  if(!isCompletionPrimitivePayload(payload,exact))throw Error('Invalid primitive completion payload')
  return payload[1]==='number-special'?decodeSpecialNumber(exactNegativeZero()):payload[1]==='null'?null:payload[2]
}

export function inspectCompletionPrimitive(value,exact=false){
  return value===undefined?groundUndefined:exact&&Object.is(value,-0)?exactNegativeZero():value
}
