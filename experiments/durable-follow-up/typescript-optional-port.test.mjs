import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { emitTypeScriptModuleArtifact } from './portable-ts.mjs'

const revision = 'f67c4528bd63169d673ca76064a66207c1dd2ce9'
const root = fileURLToPath(new URL('../../', import.meta.url))
const prefix = 'experiments/durable-follow-up/'
const fixture = {
  './state.ts': 'export {};',
  './types.ts': 'export interface Score { score: number | null; missing?: number }',
  './entry.ts': `
    import type { Score } from "./types.js";
    declare function observe(value: number | boolean | Score | null): void;
    declare function pauseScalar(label: "receiver"): Promise<Score | null>;
    declare function pause(label: "fallback"): Promise<number>;
    export async function run(cell: number | Score | null): Promise<number> {
      try {
        const a: Score = { score: null }, b: Score = a;
        cell = await pauseScalar("receiver");
        observe(cell?.score === undefined);
        observe(a?.missing === undefined);
        observe(b?.score === undefined);
        observe(b?.score === null);
        return a?.missing ?? await pause("fallback");
      } finally { observe(cell); }
    }`,
}
const clone = (value) => JSON.parse(JSON.stringify(value))

test('typed optional access preserves null receiver, missing own field and own null across checkpoints', async () => {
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
    const { scalarReplyFormat, startExplicitState, stepExplicitState, startSteppedPauseFunction, resumeSteppedPauseFunction } =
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
    assert.match(source, /observe\(cell\?\.score === undefined\)/)
    assert.match(source, /return a\?\.missing \?\? await pause\("fallback"\);/)
    const plan = clone(lowerPause(source, options))
    const receiver = startSteppedPauseFunction(plan, 4)
    assert.equal(receiver.label, 'receiver')
    const reply = { format: scalarReplyFormat, kind: 'resolve', type: 'null', value: null, step: receiver.step }
    let state = stepExplicitState(plan, clone(receiver.checkpoint), reply).state
    let sawInternalUndefined = false
    for (let i = 0; i < 80 && !state.outcome; i++) {
      if (state.frame.operands.some((value) => value?.kind === 'portable-undefined')) {
        const forged = clone(state)
        const index = forged.frame.operands.findIndex((value) => value?.kind === 'portable-undefined')
        forged.frame.operands[index] = null
        assert.throws(() => stepExplicitState(plan, forged), /Outside/)
        sawInternalUndefined = true
      }
      const next = stepExplicitState(plan, clone(state))
      if (next.kind === 'pause') break
      state = next.state
    }
    assert.ok(sawInternalUndefined)
    const fallback = resumeSteppedPauseFunction(plan, clone(receiver.checkpoint), reply)
    assert.equal(fallback.label, 'fallback')
    const done = resumeSteppedPauseFunction(plan, clone(fallback.checkpoint),
      { kind: 'resolve', value: 9, step: fallback.step })
    // Native semantics model: null receiver and absent field yield undefined,
    // initial defined own null remains null. No undefined egress is asserted.
    assert.deepEqual(done, { result: { kind: 'return', value: 9 },
      observations: [true, true, false, true, null] })

    for (const expr of ['a?.["missing"]', 'a?.score?.toString()']) {
      const rejected = lower({ ...fixture, './entry.ts': fixture['./entry.ts']
        .replace('Promise<number> {', 'Promise<number | string> {')
        .replace('a?.missing ??', expr + ' ??') })
      assert.throws(() => lowerPause(rejected, options), /Outside/)
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})
