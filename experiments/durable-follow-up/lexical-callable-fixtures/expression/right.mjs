const make = (x) => async (delta) => { const reply = await pause(1); return x += (5 + reply) + delta }
const work = make(11)
export let sequence = 8
observe(sequence)
sequence = await work(5)
observe(sequence)
