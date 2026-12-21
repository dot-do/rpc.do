import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const h = (n) => { observe(n); return n + 9 }
const fail = (n) => { throw g(n + 5) }
const pair = (a, b) => { observe(a + b); return a + b + 1 }
const f = (n) => { const value = n + 1; return pair(g(value + 1), h(value + 2)) }
const first = (n) => { const value = n + 1; try { return pair(fail(value + 1), h(value + 2)) } catch (reason) { return h(reason + 1) } }
const second = (n) => { const value = n + 1; try { return pair(g(value + 1), fail(value + 2)) } catch (reason) { return h(reason + 1) } }
observe(f(1))
observe(first(1))
observe(second(1))
export const latest = f(0)
