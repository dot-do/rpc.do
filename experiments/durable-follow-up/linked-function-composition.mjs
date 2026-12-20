import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'

export const linkedCompositionFormat = 'portable-linked-function-composition/1'

export function createLinkedFunctionComposition({ entries, fn, exportRead, runModule, runFunction }) {
  const allowed = structuredClone(entries)
  const functionPlan = structuredClone(fn)
  const port = structuredClone(exportRead)
  const descriptor = { exportRead: port, parameter: 'input', type: 'number' }
  return {
    capabilities: () => ({ format: linkedCompositionFormat, effects: ['record-observation'], binding: descriptor }),
    run(version, plan) {
      assert.equal(version, linkedCompositionFormat, 'unsupported linked composition version')
      assert.equal(plan?.format, linkedCompositionFormat)
      assert.deepEqual(Object.keys(plan).sort(), ['binding', 'fn', 'format', 'module', 'scope'])
      assert.equal(plan.scope, 'linked-function-fixture', 'fixture scope denied')
      assert.deepEqual(plan.binding, descriptor, 'unapproved explicit port')
      assert.deepEqual(plan.fn, functionPlan, 'unapproved Function artifact')
      const module = allowed.find((candidate) => isDeepStrictEqual(plan.module, candidate))
      assert(module, 'unapproved linked module artifact')
      const moduleResult = runModule(module, { exportRead: port })
      const trace = moduleResult.trace.map(([origin, value]) => ['module.observe', origin, value])
      if (moduleResult.status !== 'ok') {
        assert.equal(moduleResult.output, undefined)
        return { completion: ['module', moduleResult.status], trace }
      }
      const { value, ...identity } = moduleResult.output
      assert.deepEqual(identity, port)
      assert(Number.isSafeInteger(value) && value >= 0 && value <= 99, 'module port is not a bounded integer')
      const { result, observations } = runFunction(functionPlan, value)
      assert.equal(result.kind, 'return', 'fixture expected primitive return')
      return { completion: ['function', result.kind, result.value], trace: [
        ...trace, ['module.output', port.cell, value], ['function.input', descriptor.parameter, value],
        ...observations.map((n) => ['function.observe', n]), ['function.return', result.value],
      ] }
    },
  }
}
