const make = (x) => async () => { await pause(1); return x += 3 }
const work = make(11)
export let sequence = 8
observe(sequence)
sequence = await work()
observe(sequence)
