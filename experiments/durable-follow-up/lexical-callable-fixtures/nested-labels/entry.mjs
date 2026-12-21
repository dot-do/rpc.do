import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const f = (n) => {
  let total = 0
  outer: for (let i = 0; i < n && i < 2; i++) {
    inner: for (let j = 0; j < 2 && j < 2; j++) {
      switch (i + j) {
        case 0: total = g(total + 1); continue inner
        case 1: total = g(total + 2); continue outer
        default: total = total + 3
      }
      total = total + 4
    }
    total = g(total + 10)
  }
  return total
}
observe(f(0))
observe(f(1))
export const latest = f(2)
