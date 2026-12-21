import './side.mjs'
const decide = (n) => { observe(n); return n < 2 }
const absent = (n) => { observe(n); return null }
const combined = (n) => absent(n + 3) === null ? decide(n + 0) === false : false
observe(combined(1))
observe(combined(2))
export const latest = absent(0)
export const eligible = combined(2)
