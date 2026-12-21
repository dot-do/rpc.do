import './side.mjs'
const f = (n) => {
  const prior = n + 2
  try { throw 20 + prior } finally { return n < 3 ? prior + 5 : prior + 7 }
}
observe(f(0))
export const latest = f(3)
