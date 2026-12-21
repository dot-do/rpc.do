import './side.mjs'
const inspect = function inspect(n) {
  n = n + 10
  observe(arguments[0])
  return n + arguments.length + (arguments[1] === undefined ? (1 in arguments ? 100 : 0) : 200)
}
const missing = (n) => { const x = n + 1; return inspect(x) }
const undef = (n) => { const x = n + 1; return inspect(x, void 0) }
const numeric = (n) => { const x = n + 1; return inspect(x, 0) }
observe(missing(1))
observe(undef(1))
observe(numeric(1))
export const latest = undef(0)
