import './side.mjs'
const leaf = (n) => { observe(n); return n + 5 }
const g = (n) => leaf((observe(60), n + 3)) + (observe(70), 9)
const f = (n) => (observe(40), 4) + g((observe(50), n + 2))
const top = (n) => f((observe(80), n + 1)) + (observe(90), 2)
observe(top(1))
observe(g(0))
export const latest = f(2)
