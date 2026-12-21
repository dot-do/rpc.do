// Fixed, hand-authored native control; this never evaluates emitted TypeScript.
const cases = []
const write = process.argv[2] === 'write'
for (const [fail, reject] of [[false, false], [false, true], [true, false]]) {
  const trace = []
  const key = { [Symbol.toPrimitive](hint) { trace.push(hint); if (fail) throw 12; return 'p' } }
  const target = {
    v: 4, get p() { trace.push('get'); return this.v }, set p(value) { trace.push('set'); this.v = value },
  }
  const pause = async () => { trace.push('rhs'); if (reject) throw 42; return 5 }
  let result
  try {
    if (write) { target[key] += await pause(); result = target.v }
    else result = target[key] + await pause()
  } catch (error) { result = error }
  cases.push({ fail, reject, result, trace, ...(write ? { heap: [{ id: 0, v: target.v }] } : {}) })
}
process.stdout.write(JSON.stringify(cases))
