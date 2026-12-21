const known = new Map(['dep', 'entry'].map((name) => [
  new URL(name + '.mjs', import.meta.url).href, 'bundle:/' + name + '.mjs',
]))
const trace = []
globalThis.observe = (value) => {
  if (typeof value === 'boolean') trace.push(value)
  else {
    if (!known.has(value)) throw Error('Unexpected native module URL')
    trace.push(known.get(value))
  }
}
await import('./entry.mjs')
process.stdout.write(JSON.stringify(trace))
