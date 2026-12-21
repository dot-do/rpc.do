const make = (x) => async (delta) => { const reply = await pause(1); return x += (reply < delta ? reply + 1 : delta + 10) }
const work = make(11)
export let sequence = 8
observe(sequence)
sequence = await work(5)
observe(sequence)
