import './side.mjs'
const f = (n) => {
  const pivot = n + 2
  return n < 3 ? pivot + 5 : pivot + 7
}
observe(f(0))
export const latest = f(3)
