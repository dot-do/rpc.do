import './side.mjs'
const left = (n) => n === 0 ? 2 : 3 + left(n - 1)
const right = (n) => n === 0 ? 5 : right(n - 1) + 2
observe(left(3))
observe(right(1))
export const latest = right(3)
