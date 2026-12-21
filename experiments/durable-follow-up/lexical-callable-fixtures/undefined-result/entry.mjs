import './side.mjs'
const missing = (n) => { observe(n); return void 0 }
const literal = (n) => undefined
const same = (n) => missing(n + 1) === undefined ? true : false
observe(missing(1))
observe(literal(2))
observe(same(1))
export const latest = missing(0)
export const eligible = same(2)
