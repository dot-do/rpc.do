// Standalone data domain for bounded primitive completion values. An
// absent payload and a present JavaScript undefined are never equivalent.
export const isBoundedCompletionPrimitive=value=>value===undefined||value===null||
  typeof value==='boolean'||Number.isSafeInteger(value)&&value>=0&&value<=9999

export function encodeCompletionPrimitive(value){
  if(!isBoundedCompletionPrimitive(value))throw Error('Unsupported primitive completion payload')
  const kind=value===null?'null':typeof value
  return kind==='null'||kind==='undefined'?['completion-primitive',kind]:['completion-primitive',kind,value]
}

export function isCompletionPrimitivePayload(payload){
  if(!Array.isArray(payload)||payload[0]!=='completion-primitive')return false
  const [,kind,value]=payload
  return payload.length===2&&['undefined','null'].includes(kind)||
    payload.length===3&&['boolean','number'].includes(kind)&&typeof value===kind&&isBoundedCompletionPrimitive(value)
}

export function decodeCompletionPrimitive(payload){
  if(!isCompletionPrimitivePayload(payload))throw Error('Invalid primitive completion payload')
  return payload[1]==='null'?null:payload[2]
}

export function inspectCompletionPrimitive(value){
  return value===undefined?{kind:'undefined'}:value
}
