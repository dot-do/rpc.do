import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const f = (n) => {
  let total = 0
  for (let i = 0; i < n && i < 3; i++) {
    if (i < 1) continue
    if (n < 4) break
    total = total + g(i + 1)
  }
  return g(total + 0)
}
const clamp = (n) => { const x = n + 3; return f(x) }
observe(f(0))
observe(f(3))
observe(clamp(1))
export const latest = clamp(2)
