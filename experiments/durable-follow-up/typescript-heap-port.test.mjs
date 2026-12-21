import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { emitTypeScriptModuleArtifact, explicitEmitProfile } from './portable-ts.mjs'

const revision = '5010113f5c7c0f20117f1540af831f803981d6df'
const root = fileURLToPath(new URL('../../', import.meta.url))
const prefix = 'experiments/durable-follow-up/'
const fixture = {
  './state.ts': 'export {};',
  './types.ts': 'export interface Score { score: number }',
  './entry.ts': `
    import type { Score } from "./types.js";
    declare function observe(value: number | boolean): void;
    declare function pause(label: "delta"): Promise<number>;
    export async function run(cell: number): Promise<number> {
      try {
        const a: Score = { score: cell }, b: Score = a;
        observe(a === b);
        b.score = b.score + await pause("delta");
        return a.score;
      } finally { observe(cell); }
    }`,
}
const clone = (value) => JSON.parse(JSON.stringify(value))

test('typed alias identity and field mutation survive a portable pause; enum IIFE is not erased', async () => {
  const scratch = mkdtempSync(join(root, '.typed-heap-'))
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
    const { startSteppedPauseFunction, resumeSteppedPauseFunction } =
      await import(pathToFileURL(join(scratch, 'portable-step-state.mjs')))
    const options = { functionPort: true, settledAwait: true }
    const read = (sources, compilerOptions) => {
      const { moduleArtifact, checkerGraph } = emitTypeScriptModuleArtifact(sources, compilerOptions)
      const { entry, javascript } = clone(moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.ok(checkerGraph.semanticInputs.virtualSources.includes('./types.ts'))
      return javascript[entry]
    }
    const entry = read(fixture)
    assert.match(entry, /const a = \{ score: cell \}, b = a;/)
    assert.match(entry, /b\.score = b\.score \+ await pause\("delta"\);/)
    const plan = clone(lowerPause(entry, options))
    for (const delta of [-4, 7]) {
      const edge = startSteppedPauseFunction(plan, 4)
      assert.equal(edge.label, 'delta')
      assert.deepEqual(edge.checkpoint.heap, {
        bindings: [0, 0],
        objects: [{ id: 0, field: 'score', value: 4 }],
      })
      const done = { kind: 'resolve', value: delta, step: edge.step }
      assert.deepEqual(resumeSteppedPauseFunction(plan, clone(edge.checkpoint), done),
        { result: { kind: 'return', value: 4 + delta }, observations: [true, 4] })
      const invalid = clone(edge.checkpoint)
      invalid.heap.bindings[1] = 1
      assert.throws(() => resumeSteppedPauseFunction(plan, invalid, done), /Outside/)
    }

    const ordinaryEnum = { ...fixture, './entry.ts':
      'declare function mark(value: number): number; enum Marker { Ready = 2, Alias = Ready, Calculated = mark(3) }; ' +
      fixture['./entry.ts'].replace('return a.score;', 'return a.score + Marker.Ready;') }
    assert.throws(() => read(ordinaryEnum),
      (error) => error.phase === 'typecheck' && error.codes.includes(1294))
    const enumEntry = read(ordinaryEnum, { emitProfile: explicitEmitProfile })
    // Both member names write the reverse key 2 in source order. The third
    // member preserves an actual call in the emitted initializer.
    const ready = enumEntry.indexOf('Marker[Marker["Ready"] = 2] = "Ready"')
    const alias = enumEntry.indexOf('Marker[Marker["Alias"] = 2] = "Alias"')
    const computed = enumEntry.indexOf('Marker[Marker["Calculated"] = mark(3)] = "Calculated"')
    assert.ok(ready >= 0 && ready < alias && alias < computed)
    assert.throws(() => lowerPause(enumEntry, options), /Outside/)

    const optional = read({ ...fixture,
      './entry.ts': fixture['./entry.ts'].replace('return a.score;', 'return a?.score ?? 0;'),
    })
    assert.match(optional, /return a\?\.score \?\? 0;/)
    assert.throws(() => lowerPause(optional, options), /Outside/)
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})
