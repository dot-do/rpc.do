import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const h = (n) => { observe(n); return n + 9 }
const f = (n) => { let value = g(n + 1); value = 4 + h(n + 2); const alias = value; return alias + value }
observe(f(1))
observe(f(2))
export const latest = f(0)
