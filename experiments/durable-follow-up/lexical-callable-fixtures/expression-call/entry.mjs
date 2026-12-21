import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const h = (n) => { observe(n); return n + 9 }
const f = (n) => n < 2 ? (g(n + 2) + h(n + 1)) : g(h(n + 2))
observe(f(1))
observe(f(2))
export const latest = f(0)
