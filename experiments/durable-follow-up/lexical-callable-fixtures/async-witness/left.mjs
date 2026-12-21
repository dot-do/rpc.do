const make = (x) => async (delta) => { const reply = await pause(1); return x += (delta < reply ? delta + 1 : reply + 10) }
const work = make(7)
export let sequence = 4
observe(sequence)
sequence = await work(2)
observe(sequence)
