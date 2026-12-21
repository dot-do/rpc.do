const make = (x) => async (delta) => {
  let total = delta
  for (let i = 0; i < 2; i++) {
    const read = () => i
    const reply = await pause(1)
    total = total + read() + reply
  }
  return x += total
}
const work = make(7)
export let sequence = 4
observe(sequence)
sequence = await work(2)
observe(sequence)
