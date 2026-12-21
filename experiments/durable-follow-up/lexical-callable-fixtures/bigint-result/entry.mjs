import './side.mjs'
const exact = (n) => { observe(n); return n < 2 ? 9007199254740992n : 9007199254740993n }
const same = (n) => exact(n + 0) === 9007199254740992n ? true : false
observe(exact(1))
observe(exact(2))
observe(same(1))
observe(same(2))
export const latest = exact(2)
export const eligible = same(1)
