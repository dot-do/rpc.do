import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const f = (n) => (observe(40), 4) + g((observe(50), n + 2))
const h = (n) => g((observe(60), n + 3)) + (observe(70), 9)
observe(f(3))
observe(h(2))
export const latest = f(2)
