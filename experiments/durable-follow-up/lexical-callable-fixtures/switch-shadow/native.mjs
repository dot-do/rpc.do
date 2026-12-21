const trace = []
globalThis.observe = value => trace.push(value)
const paths = { entry: './entry.mjs', direct: './direct.mjs', tested: './tested.mjs', pretest: './pretest.mjs' }
try {
  const { latest } = await import(paths[process.argv[2]])
  console.log(JSON.stringify({ trace, latest }))
} catch (error) {
  console.log(JSON.stringify({ trace, error: error.name }))
}
