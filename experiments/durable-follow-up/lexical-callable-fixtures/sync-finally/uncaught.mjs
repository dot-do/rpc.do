import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const h = (n) => { observe(n); return n + 9 }
const fail = (n) => { throw h(n + 3) }
const f = (n) => { const value = g(n + 1); try { return h(value + 2) } finally { return fail(value + 3) } }
const x = (n) => { const value = g(n + 1); try { return fail(value + 2) } finally { return fail(value + 3) } }
observe(f(1))
observe(x(2))
export const latest = x(0)
