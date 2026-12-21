const make = (x) => async (delta) => {
  let next = delta + 1
  outer: for (let i = 0; i < 2; i++) {
    inner: for (let j = 0; j < 2; j++) {
      try {
        const reply = await pause(1)
        if (reply < delta) continue inner
        if (reply < delta + 2) break outer
        next = next + reply
      } finally {
        const cleanup = await pause(1)
        next = next + cleanup
      }
    }
  }
  return x += next
}
const work = make(7)
export let sequence = 4
observe(sequence)
sequence = await work(2)
observe(sequence)
