const make = (x) => async (delta) => { let next = delta + 1; const reply = await pause(1); if (delta < reply) { next = next + reply; } return x += next }
const work = make(7)
export let sequence = 4
observe(sequence)
sequence = await work(2)
observe(sequence)
