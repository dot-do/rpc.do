import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const f = (n) => {
  let total = 0
  outer: {
    switch (n) {
      case 0: total = g(1); break outer
      case 1: total = g(2); break
      default: total = g(3)
    }
    total = g(total + 10)
  }
  return g(total)
}
observe(f(0))
observe(f(1))
export const latest = f(2)
