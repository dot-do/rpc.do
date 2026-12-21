// Fixed, authored diagnostic controls; no emitted or external source is loaded.
function directRead() {
  try { return portablemiss } catch (error) { return error.name }
}
function tdz() {
  let n = 3
  try { { let m = typeof (n); let n = 4; return m } }
  catch (error) { return error.name + ':' + n }
}
const n = null
process.stdout.write(JSON.stringify({
  ambientOwn: Object.hasOwn(globalThis, 'portablemiss'),
  unresolved: typeof portablemiss, directRead: directRead(), tdz: tdz(),
  initialized: typeof n, explicitUndefined: typeof undefined,
}))
