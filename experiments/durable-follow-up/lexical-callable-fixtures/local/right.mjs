const make = (x) => async (delta) => { const reply = await pause(1); let next = reply; if (reply < delta) next = next + delta; return x += next }
const work = make(11)
export let sequence = 8
observe(sequence)
sequence = await work(5)
observe(sequence)
