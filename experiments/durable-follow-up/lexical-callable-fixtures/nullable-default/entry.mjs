import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const guard = (a, b) => a + b
const pair = (a, b = true) => b === null ? a + 10 : b === false ? a + 20 : b === true ? a + 30 : a + 40
const missing = (n) => { const value = n + 1; return pair(g(value)) }
const nil = (n) => { const value = n + 1; return pair(g(value), null) }
const off = (n) => { const value = n + 1; return pair(g(value), false) }
const zero = (n) => { const value = n + 1; return pair(g(value), 0) }
const undef = (n) => { const value = n + 1; return pair(g(value), void 0) }
observe(missing(1))
observe(nil(1))
observe(off(1))
observe(zero(1))
export const latest = undef(0)
