const make = (x) => () => x
const work = make(3)
observe(work())
