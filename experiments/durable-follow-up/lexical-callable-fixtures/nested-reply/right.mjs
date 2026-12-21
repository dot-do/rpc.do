const make = (x) => async (delta) => { const incoming = await pause(1); const read = () => incoming; return x += read() }
const work = make(11)
export let sequence = 8
observe(sequence)
sequence = await work(5)
observe(sequence)
