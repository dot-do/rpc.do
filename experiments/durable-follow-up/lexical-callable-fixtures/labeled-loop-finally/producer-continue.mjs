const make = (x) => async (delta) => {
  let next = delta + 1
  outer: for (let i = 0; i < 3; i++) {
    try {
      const reply = await pause(1)
      if (reply < delta) continue outer
      next = next + reply
    } finally {
      const cleanup = await pause(1)
      next = next + cleanup
    }
  }
  return x += next
}
const work = make(7)
export let sequence = 4
observe(sequence)
sequence = await work(2)
observe(sequence)
