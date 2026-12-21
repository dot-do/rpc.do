import './side.mjs'
const b = 99
const g = (n) => { observe(n); return n + 5 }
const pair = function pair(a = b, b = 3) { observe(a + b); return a + b }
const missing = (n) => { const value = n + 1; try { return pair() } catch { return g(value + 30) } }
const supplied = (n) => { const value = n + 1; return pair(g(value + 1)) }
const hole = (n) => { const value = n + 1; try { return pair(void 0, g(value + 10)) } catch { return g(value + 40) } }
observe(missing(1))
observe(supplied(1))
observe(hole(1))
export const latest = supplied(0)
