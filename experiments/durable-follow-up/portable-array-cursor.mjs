// Bounded built-in Array iteration. The default reader preserves the Values
// own-slot ABI. ESM passes an internal Get port over its private descriptor
// heap. Neither admitted caller grants custom iterator or inherited-index behavior.
export function advanceArrayCursor(array,cursor,undefinedValue, get = (array, index) => {
  const slot = array.slots[index]
  return slot.present ? slot.value : undefinedValue
}){
  if(!cursor.done&&cursor.index<array.length){
    return {done:false,value:get(array,cursor.index++)}
  }
  cursor.done=true
  return {done:true,value:undefinedValue}
}

export function drainArrayCursor(array,cursor,undefinedValue,get){
  const output=[]
  while(true){
    const next=advanceArrayCursor(array,cursor,undefinedValue,get)
    if(next.done)return output
    output.push(next.value)
  }
}
