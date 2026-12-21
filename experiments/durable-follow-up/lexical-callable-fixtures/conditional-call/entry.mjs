import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const h = (n) => { observe(n); return n + 9 }
const both = (n) => g(n + 5) + h(n + 7)
const f = (n) => n < 2 ? g(n + 3) : both(n + 1)
observe(f(1))
observe(f(2))
export const latest = f(0)
