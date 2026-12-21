const make = (x) => async (delta) => { let next = delta + 2; const reply = await pause(1); if (reply < next) next = next + delta; return x += next }
const work = make(11)
export let sequence = 8
observe(sequence)
sequence = await work(5)
observe(sequence)
