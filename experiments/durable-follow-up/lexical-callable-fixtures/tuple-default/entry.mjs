import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const zero = (n) => { observe(n); return n + 0 }
const pair = (a, b = a + 3) => { observe(b); return a + b }
const missing = (n) => { const value = n + 1; return pair(g(value + 1)) }
const given = (n) => { const value = n + 1; return pair(g(value + 1), zero(0)) }
const undef = (n) => { const value = n + 1; return pair(g(value + 1), void 0) }
observe(missing(1))
observe(given(1))
observe(undef(2))
export const latest = given(0)
