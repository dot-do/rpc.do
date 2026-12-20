// Deliberately imports only the hand-authored native oracle fixture.
const observed = []
globalThis.observe = (value) => observed.push(value)
globalThis.pause = (ok) => ok === 1 ? Promise.resolve() : Promise.reject(Error('unused rejection'))
await import('./async-namespace-fixtures/resolve/c.js')
const { live } = await import('./async-namespace-fixtures/resolve/barrel.js')
process.stdout.write(JSON.stringify({ observed, live }))
