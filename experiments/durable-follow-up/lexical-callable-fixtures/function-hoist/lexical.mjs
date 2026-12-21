import './side.mjs'
const f = (n) => {
  const found = helper()
  const helper = () => {
    observe(n)
    return n + 5
  }
  return found
}
observe(f(0))
export const latest = f(3)
