const make = (x) => async (delta) => {
  let next = delta + 1
  try {
    try {
      const reply = await pause(1)
      return next + reply
    } finally {
      const cleanup = await pause(1)
      next = next + cleanup
    }
  } catch (error) {
    const recovery = await pause(1)
    return error + recovery
  }
}
const work = make(7)
export let sequence = 4
observe(sequence)
sequence = await work(2)
observe(sequence)
