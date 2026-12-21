import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const h = (n) => { observe(n); return n + 9 }
const fail = (n) => { throw h(n + 3) }
const middle = (n) => 4 + fail(n + 2)
const f = (n) => { const value = g(n + 1); try { return middle(value + 2) + h(n + 30) } catch (reason) { return g(reason + 1) } }
observe(middle(1))
observe(f(2))
export const latest = f(0)
