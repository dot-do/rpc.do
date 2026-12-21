import './side.mjs'
const word = (n) => { observe(n); return n < 2 ? 'e\u0301😀' : '\u00e9😀' }
const same = (n) => word(n + 0) === 'e\u0301😀' ? true : false
observe(word(1))
observe(word(2))
observe(same(1))
observe(same(2))
export const latest = word(2)
export const eligible = same(1)
