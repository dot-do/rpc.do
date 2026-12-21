import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const f = (n) => {
  let first, second
  for (let i = 0; i < 2; i++) {
    if (i === 0) first = () => i
    else second = () => i
  }
  return g(first()) + g(second())
}
observe(f(0))
export const latest = f(3)
