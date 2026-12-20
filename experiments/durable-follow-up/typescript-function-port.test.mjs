import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { emitTypeScriptModuleArtifact, typedModuleArtifactFormat } from './portable-ts.mjs'

const revision = '8c56c6af6944b7bc9bca9380421dc2a53262f8f1'
const repository = fileURLToPath(new URL('../../', import.meta.url))
const prefix = 'experiments/durable-follow-up/'
const fixture = {
  './state.ts': 'export {};',
  './types.ts': 'export type Scalar = number; export type Label = "argument" | "helper";',
  './entry.ts': `
    import type { Scalar, Label } from "./types.js";
    declare function pause(label: Label): Promise<Scalar>;
    declare function observe(value: Scalar): void;
    export async function run(cell: Scalar): Promise<Scalar> {
      const helper = async (a: Scalar, b: Scalar): Promise<Scalar> => {
        observe(a);
        observe(b);
        cell = cell + a + await pause("helper");
        return b + cell;
      };
      try {
        return 20 + await helper(cell = cell + await pause("argument"), cell = cell * 2);
      } finally {
        observe(cell);
      }
    }`,
}
const json = (value) => JSON.parse(JSON.stringify(value))

test('unchanged typed emitted helper preserves caller argument order and both pause checkpoints', async () => {
  const scratch = mkdtempSync(join(repository, '.typed-function-'))
  try {
    for (const name of [
      'portable-pause.mjs', 'portable-loop-shape.mjs', 'portable-helper-location.mjs',
      'portable-eager-lowering.mjs', 'portable-operators.mjs', 'portable-completion.mjs',
      'portable-function-port.mjs', 'portable-step-state.mjs',
    ]) {
      const bytes = execFileSync('git', ['--no-replace-objects', 'show', revision + ':' + prefix + name],
        { cwd: repository, timeout: 2000, maxBuffer: 131072 })
      writeFileSync(join(scratch, name), bytes, { flag: 'wx' })
    }
    const { lowerPause, startPauseFunction, resumePauseFunction } =
      await import(pathToFileURL(join(scratch, 'portable-pause.mjs')))
    const { startSteppedPauseFunction, resumeSteppedPauseFunction } =
      await import(pathToFileURL(join(scratch, 'portable-step-state.mjs')))
    const emission = emitTypeScriptModuleArtifact(fixture)
    const payload = json(emission.moduleArtifact)
    assert.equal(payload.format, typedModuleArtifactFormat)
    assert.deepEqual(Object.keys(payload.javascript), ['./entry.js'])
    assert.ok(emission.checkerGraph.semanticInputs.virtualSources.includes('./types.ts'))
    const entry = payload.javascript[payload.entry]
    assert.doesNotMatch(entry, /(?:import|declare function|Scalar|Promise<)/)
    assert.match(entry, /helper\(cell = cell \+ await pause\("argument"\), cell = cell \* 2\)/)
    const plan = json(lowerPause(entry, { functionPort: true }))

    let stepped = startSteppedPauseFunction(plan, 2)
    let reference = startPauseFunction(plan, 2)
    assert.equal(stepped.label, 'argument')
    assert.equal(stepped.step, reference.step)
    assert.equal(stepped.checkpoint.caller, null)
    assert.deepEqual(stepped.checkpoint.frame.operands, [20, 2])
    const reply = { kind: 'resolve', value: 3, step: stepped.step }
    stepped = resumeSteppedPauseFunction(plan, json(stepped.checkpoint), reply)
    reference = resumePauseFunction(plan, json(reference.checkpoint), reply)
    assert.equal(stepped.label, 'helper')
    assert.equal(stepped.step, reference.step)
    assert.deepEqual(stepped.checkpoint.frame.parameters, [5, 10])
    assert.deepEqual(stepped.checkpoint.cells, { entry: 10 })
    assert.deepEqual(stepped.checkpoint.tape, [5, 10])
    const finish = { kind: 'resolve', value: 4, step: stepped.step }
    const expected = { result: { kind: 'return', value: 49 }, observations: [5, 10, 19] }
    assert.deepEqual(resumeSteppedPauseFunction(plan, json(stepped.checkpoint), finish), expected)
    assert.deepEqual(resumePauseFunction(plan, json(reference.checkpoint), finish), expected)

    const abort = startSteppedPauseFunction(plan, 2)
    assert.deepEqual(resumeSteppedPauseFunction(plan, json(abort.checkpoint),
      { kind: 'reject', value: 'halt', step: abort.step }),
    { result: { kind: 'throw', value: 'halt' }, observations: [2] })

    const denied = emitTypeScriptModuleArtifact({
      ...fixture, './entry.ts': fixture['./entry.ts'].replace('pause("helper")', 'ungranted("helper")')
        .replace('declare function observe', 'declare function ungranted(label: Label): Promise<Scalar>; declare function observe'),
    })
    assert.throws(() => lowerPause(denied.moduleArtifact.javascript[denied.moduleArtifact.entry],
      { functionPort: true }), /Outside/)
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})
