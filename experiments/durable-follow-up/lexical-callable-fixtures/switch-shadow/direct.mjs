import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const h = (n) => { observe(n); return n + 9 }
const f = (n) => {
  let x = g(n + 0)
  let value = 0
  switch (x) {
    case 6: const x = h(value + 1); value = g(x + 0)
    case 7: value = h(x + 2); break
    default: value = g(value + 3)
  }
  return g(value + x)
}
observe(f(2))
export const latest = f(0)
