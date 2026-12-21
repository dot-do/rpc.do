const make = (x) => async (delta) => {
  let next = delta + 1
  try {
    const reply = await pause(1)
    return next + reply
  } catch (error) {
    const transform = await pause(1)
    return error + transform
  }
}
const work = make(7)
export let sequence = 4
observe(sequence)
sequence = await work(2)
observe(sequence)
