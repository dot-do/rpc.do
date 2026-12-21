// A bounded built-in Array iterator over modeled own slots only. Profiles
// using this helper exclude inherited indexed values and custom iterators.
export function advanceArrayCursor(array,cursor,undefinedValue){
  if(!cursor.done&&cursor.index<array.length){
    const slot=array.slots[cursor.index++]
    return {done:false,value:slot.present?slot.value:undefinedValue}
  }
  cursor.done=true
  return {done:true,value:undefinedValue}
}

export function drainArrayCursor(array,cursor,undefinedValue){
  const output=[]
  while(true){
    const next=advanceArrayCursor(array,cursor,undefinedValue)
    if(next.done)return output
    output.push(next.value)
  }
}
