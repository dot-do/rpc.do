import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const f = (n) => {
  let total = 0
  outer: for (let i = 0; i < n && i < 3; i++) {
    switch (i) {
      case 0: total = g(total + 1); continue outer
      case 1: total = g(total + 2); break
      default: total = g(total + 3)
    }
    total = g(total + 10)
  }
  return total
}
observe(f(0))
observe(f(1))
export const latest = f(3)
