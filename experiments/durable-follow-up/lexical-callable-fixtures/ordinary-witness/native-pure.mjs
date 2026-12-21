// Fixed authored control for both lazy source arms. No dynamic source input.
const f = n => {
  const pivot = n + 2
  return n < 3 ? pivot + 5 : pivot + 7
}
console.log(JSON.stringify([-0,0,1,2,3].map(n=>[f(n),n<3])))
