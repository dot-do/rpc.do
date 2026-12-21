// Pure, noncoercing equality modes for admitted primitives and internal refs.
export function scalarIdentity(mode,left,right){
  if(mode==='strict')return left===right
  if(mode==='same')return Object.is(left,right)
  if(mode==='zero')return left===right||Number.isNaN(left)&&Number.isNaN(right)
  throw Error('Outside the portable identity modes')
}
