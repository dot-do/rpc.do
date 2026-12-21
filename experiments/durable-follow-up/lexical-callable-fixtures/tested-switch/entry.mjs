import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const h = (n) => { observe(n); return n + 9 }
const f = (n) => {
  let value = 0
  switch (g(n + 8)) {
    case h(4): value = h(value + 1)
    default: value = g(value + 2)
    case h(5): value = h(value + 3); break
  }
  return g(value + 0)
}
observe(f(0))
observe(f(1))
export const latest = f(2)
