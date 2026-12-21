const make = (x) => async (delta) => { const reply = await pause(1); let next = delta; if (delta < reply) { next = next + reply; } return x += next }
const work = make(7)
export let sequence = 4
observe(sequence)
sequence = await work(2)
observe(sequence)
