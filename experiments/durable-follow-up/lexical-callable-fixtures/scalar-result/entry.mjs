import './side.mjs'
const decide = (n) => n < 2
const absent = (n) => n < 2 ? null : null
observe(decide(1))
observe(decide(2))
observe(absent(1))
export const latest = absent(0)
export const eligible = decide(2)
