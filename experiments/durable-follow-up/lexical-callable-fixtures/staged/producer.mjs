const make = (x) => async (delta) => {
  let next = delta + 1
  const first = await pause(1)
  next = next + first
  const second = await pause(1)
  if (second < next) next = next + second
  return x += next
}
const work = make(7)
export let sequence = 4
observe(sequence)
sequence = await work(2)
observe(sequence)
