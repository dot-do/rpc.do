const make = (x) => async (delta) => {
  let next = delta + 1
  try {
    const reply = await pause(1)
    next = next + reply
  } finally {
    const cleanup = await pause(1)
    next = next + cleanup
  }
  return x += next
}
const work = make(7)
export let sequence = 4
observe(sequence)
sequence = await work(2)
observe(sequence)
