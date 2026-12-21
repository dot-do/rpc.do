const make = (x) => async (delta) => {
  let first, second
  for (var i = 0; i < 2; i++) {
    if (i === 0) first = () => i
    else second = () => i
  }
  const reply = await pause(1)
  return x += first() + second() + reply
}
const work = make(7)
export let sequence = 4
observe(sequence)
sequence = await work(2)
observe(sequence)
