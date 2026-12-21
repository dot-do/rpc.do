const make = (x) => async (delta) => {
  let first, second, third
  for (let i = 0; i < 3; i++) {
    if (i === 0) first = () => i
    else if (i === 1) second = () => i
    else third = () => i
  }
  const reply = await pause(1)
  return x += first() + second() + third() + reply
}
const work = make(7)
export let sequence = 4
observe(sequence)
sequence = await work(2)
observe(sequence)
