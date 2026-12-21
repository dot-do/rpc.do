import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const target = (n, ...values) => { observe(n); return n + values.length + (values[0] === undefined ? (0 in values ? 100 : 0) : 200) }
const relay = (n, ...rest) => target(g(n + 1), ...rest)
const missing = (n) => { const x = n + 1; return relay(x) }
const undef = (n) => { const x = n + 1; return relay(x, void 0) }
const both = (n) => { const x = n + 1; return relay(x, void 0, g(x + 2)) }
observe(missing(1))
observe(undef(1))
observe(both(1))
export const latest = both(0)
