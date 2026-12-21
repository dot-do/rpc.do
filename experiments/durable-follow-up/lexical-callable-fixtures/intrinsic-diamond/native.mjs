const observed = []
globalThis.observe = value => observed.push(value)
const mode = process.argv[2]
const cases = { success: './success/entry.mjs', sharedreject: './sharedreject/entry.mjs', leftreject: './leftreject/entry.mjs' }
try {
  const result = await import(cases[mode])
  console.log(JSON.stringify({ status: 'ok', observed, latest: result.latest }))
} catch (rejection) {
  await new Promise(setImmediate)
  console.log(JSON.stringify({ status: 'PromiseRejection', observed, rejection }))
}
