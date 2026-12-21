const make = (x) => async (delta) => {
  const incoming = await pause(1)
  const read = () => incoming
  const extra = await pause(1)
  return x += read() + extra
}
const work = make(7)
export let sequence = 4
observe(sequence)
sequence = await work(2)
observe(sequence)
