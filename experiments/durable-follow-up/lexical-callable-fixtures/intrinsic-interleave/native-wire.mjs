const observed = []
globalThis.observe = value => observed.push(value)
try {
  const result = await (process.argv[2] === 'success' ? import('./entry.mjs') : import('./failure.mjs'))
  console.log(JSON.stringify({ status: 'ok', observed, latest: result.latest }))
} catch (rejection) {
  // The failed root does not revoke the surviving independent sibling.
  // Drain its bounded authored promise work before sampling the trace.
  await new Promise(setImmediate)
  console.log(JSON.stringify({ status: 'PromiseRejection', observed, rejection }))
}
