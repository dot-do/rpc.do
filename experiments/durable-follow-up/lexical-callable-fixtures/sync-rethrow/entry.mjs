import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const h = (n) => { observe(n); return n + 9 }
const f = (n) => {
  const value = g(n + 1)
  try {
    try { throw h(value + 2) } catch (reason) { throw reason }
  } finally { g(value + 3) }
}
observe(f(1))
export const latest = 20
