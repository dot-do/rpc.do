import { deepStrictEqual } from 'node:assert'

const trace = []
globalThis.observe = value => trace.push(value)
let actualError = ''
try { await import('../reference-arguments/abrupt.mjs') } catch (e) { actualError = e.name }

// Fixed native control can catch and observe the exact effects concealed
// by the actual failed ESM evaluation.
const owner = {}
let bodies = 0
function old(a, b) { bodies++; return a + b }
function replacement(a, b) { bodies++; return a + b }
owner.run = old
let controlError = ''
try { owner.run((owner.run = replacement, 1), (owner.missing.value, 2)) } catch (e) { controlError = e.name }
deepStrictEqual({ controlError, bodies, installed: owner.run === replacement },
  { controlError: 'TypeError', bodies: 0, installed: true })
console.log(JSON.stringify({ trace, error: actualError }))
