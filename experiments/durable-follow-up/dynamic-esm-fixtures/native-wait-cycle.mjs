const trace = []
let reachedCheckpoint
const checkpoint = new Promise((resolve) => { reachedCheckpoint = resolve })
globalThis.observe = (n) => {
  trace.push(n)
  if (n === 2) reachedCheckpoint()
}
let outcome = 'pending'
import('./wait-cycle/entry.mjs').then(() => { outcome = 'fulfilled' }, () => { outcome = 'rejected' })
await checkpoint // Real target-graph progress, not timeout inference.
await import('./wait-cycle/control.mjs')
await new Promise(setImmediate) // Give already-queued reactions a turn, not a deadline.
process.stdout.write(JSON.stringify({ outcome, trace }))
