import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const h = (n) => { observe(n); return n + 9 }
const f = (n) => { const value = g(n + 1); try { value = h(n + 2) } catch (error) { observe(80) } return h(value + 0) }
observe(f(1))
observe(f(2))
export const latest = f(0)
