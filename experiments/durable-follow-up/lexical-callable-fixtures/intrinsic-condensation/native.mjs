const observed = []
globalThis.observe = value => observed.push(value)
const cases = { tailsuccess: './tailsuccess/entry.mjs', tailtdz: './tailtdz/entry.mjs', rootsuccess: './rootsuccess/entry.mjs' }
try {
  const result = await import(cases[process.argv[2]])
  console.log(JSON.stringify({ status: 'ok', observed, latest: result.latest }))
} catch (error) {
  await new Promise(setImmediate)
  console.log(JSON.stringify({ status: error.name, observed }))
}
