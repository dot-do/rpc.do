const make = (x) => () => x += 2
const left = make(3)
const right = make(8)
const selector = 7
const pick = () => (selector < 5 ? left : right)()
observe(pick())
observe(left())
observe(right())
