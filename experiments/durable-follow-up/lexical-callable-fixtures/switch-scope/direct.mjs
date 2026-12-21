import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const h = (n) => { observe(n); return n + 9 }
const f = (n) => {
  let value = 0
  switch (g(n + 0)) {
    case 6: const inner = h(value + 1); value = g(inner + 0)
    case 7: value = h(inner + 2); break
    default: value = g(value + 3)
  }
  return g(value + 0)
}
observe(f(2))
export const latest = f(0)
