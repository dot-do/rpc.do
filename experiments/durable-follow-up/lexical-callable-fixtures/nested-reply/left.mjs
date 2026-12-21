const make = (x) => async (delta) => { const incoming = await pause(1); const read = () => incoming; return x += read() }
const work = make(7)
export let sequence = 4
observe(sequence)
sequence = await work(2)
observe(sequence)
