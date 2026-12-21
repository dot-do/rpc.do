// Fixed, hand-authored native control; this never evaluates emitted TypeScript.
const cases = []
for (const [fail, reject] of [[false, false], [false, true], [true, false]]) {
  const trace = []
  const key = { [Symbol.toPrimitive](hint) { trace.push(hint); if (fail) throw 12; return 'p' } }
  const target = { v: 4, get p() { trace.push('get'); return this.v } }
  const pause = async () => { trace.push('rhs'); if (reject) throw 42; return 5 }
  let result
  try { result = target[key] + await pause() } catch (error) { result = error }
  cases.push({ fail, reject, result, trace })
}
process.stdout.write(JSON.stringify(cases))
