import assert from 'node:assert/strict'

export const compositionFormat = 'portable-numeric-composition/1'
const binding = { from: 'count', to: 'input', type: 'bounded-int' }

// The fixture hosts only these known artifacts. There is no external authority,
// generic output-by-trace, arbitrary instruction rewriting or source execution.
export function createNumericComposition({ entries, template, runModule, runFunction }) {
  const admitted = entries.map((entry) => structuredClone(entry))
  const fn = structuredClone(template)
  assert.deepEqual(fn, { format: 'portable-values/5', code: [
    ['return', ['binary', '+', ['binary', '*', ['lit', 0], ['lit', 3]], ['lit', 2]]],
  ] }, 'unexpected specialization template')
  return {
    capabilities: () => ({ format: compositionFormat, authority: 'admitted-numeric-fixture-only', effects: [] }),
    run(version, plan) {
      assert.equal(version, compositionFormat, 'unsupported composition version')
      assert.equal(plan?.format, compositionFormat)
      assert.deepEqual(Object.keys(plan).sort(), ['binding', 'fn', 'format', 'module', 'scope'])
      assert.equal(plan.scope, 'numeric-fixture', 'fixture scope denied')
      assert.deepEqual(plan.binding, binding)
      assert.deepEqual(plan.fn, fn, 'unapproved Function artifact')
      const module = admitted.find((candidate) => {
        try { assert.deepEqual(plan.module, candidate); return true } catch { return false }
      })
      assert(module, 'unapproved module artifact')
      const outcome = runModule(module)
      assert.equal(outcome.status, 'ok')
      assert.equal(outcome.trace.length, 1)
      const [[source, count]] = outcome.trace
      assert.equal(source, './entry.js')
      assert(Number.isSafeInteger(count) && count >= 0 && count <= 99, 'count output is outside its bound')
      // The existing values profile only admits a zero-parameter entry.
      // Bind the single verified hole as a literal, then run the existing validator.
      const invocation = structuredClone(fn)
      invocation.code[0][1][2][2] = ['lit', count]
      const result = runFunction(invocation)
      assert.equal(result.kind, 'return')
      assert(Number.isSafeInteger(result.value))
      return { trace: [['module.result', 'count', count], ['function.input', 'input', count], ['function.return', result.value]],
        result: result.value }
    },
  }
}
