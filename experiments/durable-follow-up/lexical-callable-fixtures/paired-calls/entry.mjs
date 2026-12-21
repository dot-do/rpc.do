import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const h = (n) => { observe(n); return n + 9 }
const f = (n) => g(n + 2) + h(n + 1)
const pair = (n) => f(n + 0) + f(n + 1)
observe(f(3))
observe(pair(0))
export const latest = pair(1)
