const make = (x) => async (delta) => {
  let next = delta + 1
  try {
    try {
      const reply = await pause(1)
      throw next + reply
    } finally {
      const inner = await pause(1)
      next = next + inner
    }
  } finally {
    const outer = await pause(1)
    return next + outer
  }
}
const work = make(7)
export let sequence = 4
observe(sequence)
sequence = await work(2)
observe(sequence)
