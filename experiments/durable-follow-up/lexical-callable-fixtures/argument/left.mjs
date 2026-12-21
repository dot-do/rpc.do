const make = (x) => async (delta) => { await pause(1); return x += delta }
const work = make(7)
export let sequence = 4
observe(sequence)
sequence = await work(2)
observe(sequence)
