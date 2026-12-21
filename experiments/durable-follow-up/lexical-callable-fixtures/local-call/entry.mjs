import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const h = (n) => { observe(n); return n + 9 }
const f = (n) => { const value = g(n + 1); let next = h(value + value); return next + value }
observe(f(1))
observe(f(2))
export const latest = f(0)
