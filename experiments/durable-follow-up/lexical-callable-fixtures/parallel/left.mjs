const make = (x) => async () => { await pause(1); return x += 3 }
const work = make(7)
export let sequence = 4
observe(sequence)
sequence = await work()
observe(sequence)
