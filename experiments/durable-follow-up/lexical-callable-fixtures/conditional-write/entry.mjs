import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const h = (n) => { observe(n); return n + 9 }
const f = (n) => {
  let value = g(n + 1)
  if (n < 2) { value = h(n + 2) }
  return g(value + 0)
}
observe(f(1))
observe(f(2))
export const latest = f(0)
