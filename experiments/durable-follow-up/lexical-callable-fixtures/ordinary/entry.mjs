import './side.mjs'
const g = (n) => n + 5
const f = (n) => 4 + g(n + 2)
const h = (n) => g(n + 3) + 9
observe(f(3))
observe(h(2))
observe(g(0))
observe(f(1))
export const latest = f(2)
