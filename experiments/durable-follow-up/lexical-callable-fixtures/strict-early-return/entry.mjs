import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const h = (n) => { observe(n); return n + 9 }
const inspect = function inspect(a, b = a + 3) {
  if (arguments[1] === undefined) {
    const result = g(a + 1)
    return result + b
  }
  return h(b + 2)
}
const missing = (n) => { const x = n + 1; return inspect(x) }
const undef = (n) => { const x = n + 1; return inspect(x, void 0) }
const numeric = (n) => { const x = n + 1; return inspect(x, 0) }
observe(missing(1))
observe(undef(1))
observe(numeric(1))
export const latest = undef(0)
