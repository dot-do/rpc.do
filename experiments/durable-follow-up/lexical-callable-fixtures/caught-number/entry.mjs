import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const h = (n) => { observe(n); return n + 9 }
const f = (n) => { const value = g(n + 1); try { throw h(value + 2) } catch (reason) { return g(reason + 1) } }
observe(f(1))
observe(f(2))
export const latest = f(0)
