const make = (x) => async (delta) => {
  let next = delta + 1
  for (let i = 0; i < 2; i++) {
    const reply = await pause(1)
    next = next + reply
  }
  return x += next
}
const work = make(7)
export let sequence = 4
observe(sequence)
sequence = await work(2)
observe(sequence)
