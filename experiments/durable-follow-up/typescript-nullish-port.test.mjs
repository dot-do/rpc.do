import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { emitTypeScriptModuleArtifact } from './portable-ts.mjs'

const revision = '363bc7f501417be9210598a87367509ab5389355'
const root = fileURLToPath(new URL('../../', import.meta.url))
const prefix = 'experiments/durable-follow-up/'
const fixture = {
  './state.ts': 'export {};',
  './types.ts': 'export type Scalar = number | string | boolean | null;',
  './entry.ts': `
    import type { Scalar } from "./types.js";
    declare function observe(value: Scalar): void;
    declare function pauseScalar(label: "left"): Promise<Scalar>;
    declare function pause(label: "rhs"): Promise<number>;
    export async function run(cell: Scalar): Promise<Scalar> {
      try {
        cell = (await pauseScalar("left")) ?? await pause("rhs");
        return cell;
      } finally { observe(cell); }
    }`,
}
const clone = (value) => JSON.parse(JSON.stringify(value))

test('typed nullish emit keeps falsy values and suspends only the null RHS', async () => {
  const scratch = mkdtempSync(join(root, '.typed-nullish-'))
  try {
    for (const name of [
      'portable-pause.mjs', 'portable-loop-shape.mjs', 'portable-helper-location.mjs',
      'portable-eager-lowering.mjs', 'portable-operators.mjs', 'portable-completion.mjs',
      'portable-function-port.mjs', 'portable-step-state.mjs', 'portable-promise-reaction.mjs',
      'settled-aggregate.mjs', 'promise-reaction.mjs',
    ]) {
      const bytes = execFileSync('git', ['--no-replace-objects', 'show', revision + ':' + prefix + name],
        { cwd: root, timeout: 2000, maxBuffer: 131072 })
      writeFileSync(join(scratch, name), bytes, { flag: 'wx' })
    }
    const { lowerPause } = await import(pathToFileURL(join(scratch, 'portable-pause.mjs')))
    const { scalarReplyFormat, startSteppedPauseFunction, resumeSteppedPauseFunction } =
      await import(pathToFileURL(join(scratch, 'portable-step-state.mjs')))
    const options = { functionPort: true, settledAwait: true }
    const lower = (sources) => {
      const result = emitTypeScriptModuleArtifact(sources)
      const { entry, javascript } = clone(result.moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.ok(result.checkerGraph.semanticInputs.virtualSources.includes('./types.ts'))
      assert.doesNotMatch(javascript[entry], /import|Scalar>|declare function/)
      return javascript[entry]
    }
    const source = lower(fixture)
    assert.match(source, /cell = \(await pauseScalar\("left"\)\) \?\? await pause\("rhs"\);/)
    const plan = clone(lowerPause(source, options))
    for (const [type, value] of [['boolean', false], ['string', ''], ['null', null]]) {
      const first = startSteppedPauseFunction(plan, 0)
      const leftReply = { format: scalarReplyFormat, kind: 'resolve', step: first.step, type, value }
      let next = resumeSteppedPauseFunction(plan, clone(first.checkpoint), leftReply)
      const requests = [first.label]
      if (value === null) {
        assert.equal(next.kind, 'pause')
        requests.push(next.label)
        const forged = clone(next.checkpoint)
        forged.replies[0] = { ...leftReply, type: 'boolean', value: false }
        assert.throws(() => resumeSteppedPauseFunction(plan, forged,
          { kind: 'resolve', step: next.step, value: 7 }), /Outside/)
        next = resumeSteppedPauseFunction(plan, clone(next.checkpoint),
          { kind: 'resolve', step: next.step, value: 7 })
      }
      assert.deepEqual(requests, value === null ? ['left', 'rhs'] : ['left'])
      const expected = value === null ? 7 : value
      assert.deepEqual(next, { result: { kind: 'return', value: expected }, observations: [expected] })
    }
    // This port's scalar-host reply channel is intentionally not used for
    // numbers. Verify zero on the numeric entry parameter instead.
    const numeric = lower({ ...fixture, './entry.ts': fixture['./entry.ts']
      .replace('(await pauseScalar("left")) ??', 'cell ??') })
    assert.match(numeric, /cell = cell \?\? await pause\("rhs"\);/)
    assert.deepEqual(startSteppedPauseFunction(clone(lowerPause(numeric, options)), 0),
      { result: { kind: 'return', value: 0 }, observations: [0] })

    assert.throws(() => lower({ ...fixture, './entry.ts': fixture['./entry.ts'].replace('pauseScalar("left")', 'pauseScalar(42)') }),
      (error) => error.phase === 'typecheck' && error.codes.includes(2345))
    const notGranted = lower({ ...fixture, './entry.ts': fixture['./entry.ts']
      .replace('declare function pause(label', 'declare function external(label: "rhs"): Promise<number>; declare function pause(label')
      .replace('await pause("rhs")', 'await external("rhs")') })
    assert.throws(() => lowerPause(notGranted, options), /Outside/)
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})
