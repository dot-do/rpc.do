import './side.mjs'
const f = (n) => {
  let first = 0
  try { first = helper() } catch (error) { observe(n) }
  let value = n
  value = n + 3
  function helper() {
    observe(value)
    return value + 5
  }
  return first + helper()
}
observe(f(0))
export const latest = f(3)
