import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const f = (n) => {
  let remaining = n < 3 ? n : 3
  let total = 0
  do {
    total = total + g(remaining + 0)
    remaining--
  } while (0 < remaining)
  return g(total + remaining)
}
const clamp = (n) => { const x = n + 3; return f(x) }
observe(f(0))
observe(f(3))
observe(clamp(1))
export const latest = f(2)
