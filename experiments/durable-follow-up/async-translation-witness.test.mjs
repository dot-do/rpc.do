import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { compileNamespaceSourceMapping } from './linked-source-manifest.mjs'
import { createLinkedModuleStepper } from './linked-module-envelope.mjs'
import { closureContinuationGraph } from './closure-transition.mjs'
import { createAsyncTranslationWitness, verifyAsyncTranslationWitness, projectAsyncTranslationSource,
  projectAsyncTranslationTarget } from './async-translation-witness.mjs'

test('independent async witness maps one owned await into its static continuation without granting a receipt', () => {
  const entry = './entry.mjs', owner = './left.mjs', files = new URL('./lexical-callable-fixtures/async-witness/', import.meta.url)
  const chosen = { module: owner, factory: 'make', closure: 'work', result: 'sequence' }
  const sources = Object.fromEntries(['entry', 'left', 'right'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const source = sources[owner], { envelope } = compileNamespaceSourceMapping(sources, entry)
  const projectedSource = projectAsyncTranslationSource(source, chosen)
  const projectedTarget = projectAsyncTranslationTarget(envelope, chosen)
  const witness = createAsyncTranslationWitness(source, envelope, chosen)
  assert.equal(source.slice(...projectedSource.await.span), 'await pause(1)')
  assert.equal(source.slice(...projectedSource.resume.span), 'return x += (delta < reply ? delta + 1 : reply + 10)')
  assert.equal(source.slice(...projectedSource.caller.span), 'sequence = await work(2)')
  const delta = envelope.modules.find(m => m.url === owner).steps[0][2][2]
  assert.deepEqual(projectedTarget.continuation, closureContinuationGraph(delta))
  assert.deepEqual(verifyAsyncTranslationWitness(source, envelope, chosen, JSON.parse(JSON.stringify(witness))), witness)
  for (const edit of [
    candidate => { candidate.await.span[0]++ },
    candidate => { candidate.continuation.entry = 2 },
    candidate => { candidate.owner = entry },
    candidate => { candidate.receipt = { owner, site: 1, occurrence: 1, fulfilled: true, value: 4 } },
  ]) {
    const candidate = structuredClone(witness)
    edit(candidate)
    assert.throws(() => verifyAsyncTranslationWitness(source, envelope, chosen, candidate), /witness mismatch/)
  }
  const invalidTarget = structuredClone(envelope)
  invalidTarget.modules.find(m => m.url === owner).steps[0][2][3] = 0
  assert.throws(() => verifyAsyncTranslationWitness(source, invalidTarget, chosen, witness), /target continuation/)
  const wrongBranch = structuredClone(envelope)
  const expr = wrongBranch.modules.find(m => m.url === owner).steps[0][2][2][3]
  ;[expr[2], expr[3]] = [expr[3], expr[2]]
  assert.throws(() => verifyAsyncTranslationWitness(source, wrongBranch, chosen, witness), /expression mismatch/)
  assert.throws(() => verifyAsyncTranslationWitness(source.replace('pause(1)', 'pause(0)'), envelope, chosen, witness), /owned await/)
  const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
  assert.throws(() => createLinkedModuleStepper(envelope, { exportRead, fixtureReplies: [{ owner: entry, occurrence: 1, fulfilled: true, value: 4 }, { owner: './right.mjs', occurrence: 1, fulfilled: true, value: 9 }] }),
    /owned namespace fixture/)
  for (const [mode, value] of [['success', 4], ['success', 1], ['reject', 0]]) {
    const fulfilled = mode === 'success'
    const machine = createLinkedModuleStepper(envelope, { exportRead, fixtureReplies: [{ owner, occurrence: 1, fulfilled,
      ...(fulfilled ? { value } : {}) }, { owner: './right.mjs', occurrence: 1, fulfilled: true, value: 9 }] })
    const records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(s => s.kind === 'observe').map(s => s.value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), mode, String(value)],
      { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, v]) => v), awaits: checkpoints.length,
      ...(result.output ? { latest: result.output.value } : { reason: 'fixture' }) }, native)
    assert.equal(result.output?.value, fulfilled ? value === 4 ? 10 : 18 : undefined)
  }
})
