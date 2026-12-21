import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const h = (n) => { observe(n); return n + 9 }
const f = (n) => {
  let x = g(n + 4)
  let value = 0
  switch (x) {
    case h(1): const x = h(value + 1); value = g(x + 0)
    case h(x + 0): value = h(x + 2); break
    default: value = g(value + 3)
  }
  return g(value + x)
}
export const latest = f(0)
