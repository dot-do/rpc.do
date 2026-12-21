import './side.mjs'
const g = (n) => { observe(n); return n + 5 }
const f = (n) => {
  let prior = 0
  {
    if (value === undefined) prior = g(n + 1)
    let value;
    value = g(n + 2)
    prior = prior + value
  }
  return prior
}
observe(f(0))
export const latest = f(3)
