import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const count = (n, ...rest) => { observe(rest.length); return n + rest.length }
const missing = (n) => { const x = n + 1; return count(g(x)) }
const undef = (n) => { const x = n + 1; return count(g(x), void 0) }
const both = (n) => { const x = n + 1; return count(g(x), void 0, g(x + 1)) }
observe(missing(1))
observe(undef(1))
observe(both(1))
export const latest = both(0)
