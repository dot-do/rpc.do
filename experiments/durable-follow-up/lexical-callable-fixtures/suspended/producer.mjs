const make = (x) => () => x += 3
export const work = make(7)
export const peer = make(7)
export let sequence = work()
observe(sequence)
await pause(1)
sequence = work()
observe(sequence)
