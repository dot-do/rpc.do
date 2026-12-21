import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test } from 'node:test'
import ts from 'typescript'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph } from './static-esm-graph.mjs'
import { createLinkedModuleStepper, lowerLinkedModuleEnvelope, replayLinkedModulePrefix, linkedReplayWitnessFormat } from './linked-module-envelope.mjs'
import { inspectOwnedResumeProgramCutAdapter, runOwnedResumeProgramCut } from './owned-resume-program-cut-adapter.mjs'

if (!process.env.ORDINARY_PROGRAM_CUT_ROOT) throw Error('Provide the paired primitives Program cut described in INLINE-GRAPHDL.md')
const { ownedMultiResumeProgramCutFormat, createOwnedResumeProgramReference, encodeOwnedResumeProgramCut, readOwnedResumeProgramCut } =
  await import(pathToFileURL(resolve(process.env.ORDINARY_PROGRAM_CUT_ROOT, 'owned-resume-program-cut.mjs')))
const reader = { readOwnedResumeProgramCut }
const base = new URL('./owned-resume-program-fixtures/', import.meta.url), entry = './entry.mjs', cell = name => entry + ':' + name
const parse = code => lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: code }, entry, { ownedRecords: 'class-array-owned-resume' }))
const port = { exportRead: { module: entry, export: 'withHole', cell: cell('withHole'), type: 'number' } }
function emitted(mode, fixtures = base) {
  const code = readFileSync(new URL(mode + '/emitted/entry.mjs', fixtures), 'utf8')
  const options = { strict: true, types: [], lib: ['lib.es2022.d.ts'], libReplacement: false, target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, verbatimModuleSyntax: true, erasableSyntaxOnly: true,
    isolatedModules: true, sourceMap: true, inlineSources: true, noEmitOnError: true }
  const program = ts.createProgram([fileURLToPath(new URL(mode + '/typed/entry.mts', fixtures))], options)
  assert.equal(ts.version, '5.9.3')
  assert.deepEqual(ts.getPreEmitDiagnostics(program), [])
  let js
  assert.equal(program.emit(undefined, (file, data) => { if (file.endsWith('.mjs')) js = data }).emitSkipped, false)
  assert.equal(js, code)
  return code
}

test('unchanged v5 bytes retain receiver and sparse arrays through await in independent evaluators', async () => {
  const cases = []
  for (const mode of ['success', 'failure']) {
    const envelope = parse(emitted(mode)), bytes = encodeOwnedResumeProgramCut(envelope)
    assert.deepEqual(readOwnedResumeProgramCut(bytes).program, envelope)
    const reference = createOwnedResumeProgramReference(bytes), target = inspectOwnedResumeProgramCutAdapter(bytes, reader)
    const direct = createLinkedModuleStepper(envelope, port), success = mode === 'success'
    const evidence = []
    for (const tag of ['start', 'resume', 'settle']) {
      const actual = reference.step()
      assert.equal(actual.job[0], tag)
      evidence.push(actual)
      direct.step()
      if (tag !== 'settle') {
        assert.throws(() => reference.result(), /pending owned continuation/)
        assert.throws(() => direct.result(), /still has queued/)
      }
    }
    assert.equal(reference.step(), null)
    assert.equal(direct.step(), null)
    assert.deepEqual(evidence, target.steps)
    assert.deepEqual(reference.result(), target.outcome)
    const [pause, resume, settle] = evidence
    assert.deepEqual(pause.after, { suspended:[entry,6,1], queue:[['resume',entry,success,success ? 1 : 42]],
      receiverField:7, arrays:[[cell('empty'),0],[cell('hole'),1]],
      outputs:[[cell('omitted'),['uninitialized']],[cell('withHole'),['uninitialized']]], publishable:false })
    assert.deepEqual(pause.events.filter(e => e[0] === 'receiver-allocate'), [['receiver-allocate',cell('point'),1,7]])
    assert.equal(resume.after.receiverField, success ? 0 : 7)
    assert.deepEqual(resume.after.arrays, pause.after.arrays)
    assert.equal(resume.after.publishable, false)
    assert.equal(settle.after.publishable, success)
    assert.deepEqual(resume.events.filter(e => ['receiver-write','member-reference','spread','call'].includes(e[0])),
      success ? [
        ['receiver-write',cell('point'),1,'raw',0],
        ['spread',cell('empty'),[]], ['call',cell('pair'),[0],4],
        ['spread',cell('hole'),[{kind:'undefined'}]], ['call',cell('pair'),[0,{kind:'undefined'}],5],
        ['member-reference',cell('point'),1,'size'],
      ] : [])
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', base)), mode], { timeout: 2000, maxBuffer: 8192, env: {PATH:process.env.PATH} }))
    assert.deepEqual(native.trace, success ? [10,'pulse',4,5] : [10,'pulse'])
    assert.deepEqual(target.outcome.effects.map(e => e[2]), native.trace.filter(v => typeof v === 'number'))
    assert.deepEqual(target.outcome, success ? { status:'ok', result:native.ports.withHole, effects:target.outcome.effects } :
      { status:'SourceThrow', rejection:native.reason, effects:target.outcome.effects })
    cases.push({ bytes, outcome:target.outcome })
  }
  class Endpoint extends RpcTarget {
    run(bytes) { received.push(bytes); return runOwnedResumeProgramCut(bytes, reader) }
  }
  const received = [], previous = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-resume-program-cut')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/owned-resume-program-cut'))
    assert.deepEqual(await Promise.all(cases.map(({bytes}) => rpc.run(bytes))), cases.map(({outcome}) => outcome))
    assert.deepEqual(received, cases.map(({bytes}) => bytes))
  } finally { globalThis.fetch = previous }
})

test('closed owned-state profile rejects replacement handles, fake cursors, and receipt claims before evaluation', () => {
  const existing = parse(emitted('success')), original = encodeOwnedResumeProgramCut(existing)
  for (const edit of [
    p => { p.receipt = { owner:entry, site:6, value:1 } },
    p => { p.limits.jobs++ },
    p => { p.program.modules[0].steps[7][1][1] = cell('other') },
    p => { p.program.modules[0].steps[9][2][2][1][1] = cell('other') },
    p => { const ops = p.program.modules[0].steps; [ops[4], ops[6]] = [ops[6], ops[4]] },
    p => { p.program.modules[0].steps[6][0] = 'pause' },
  ]) {
    const forged = readOwnedResumeProgramCut(original)
    edit(forged)
    const bytes = new TextEncoder().encode(JSON.stringify(forged))
    assert.throws(() => createOwnedResumeProgramReference(bytes), /Invalid owned resume Program/)
    assert.throws(() => inspectOwnedResumeProgramCutAdapter(bytes, reader), /Invalid owned resume Program/)
  }
})

test('same typed v6 frame across both intrinsic sites matches native and exact paired private-state evidence', async () => {
  const fixtures = new URL('./lexical-callable-fixtures/owned-record/class-array-multi-resume/', import.meta.url)
  const scalarPort = { exportRead: { module:entry, export:'latest', cell:cell('latest'), type:'number' } }
  const cases = []
  for (const [mode, observations, reason] of [
    ['success', [10,'pulse-1',11,'pulse-2',4,5], undefined],
    ['first-reject', [10,'pulse-1','pulse-2'], 41],
    ['second-reject', [10,'pulse-1',11,'pulse-2'], 42],
  ]) {
    const envelope = parse(emitted(mode, fixtures))
    const bytes = encodeOwnedResumeProgramCut(envelope, ownedMultiResumeProgramCutFormat)
    const selected = readOwnedResumeProgramCut(bytes)
    assert.deepEqual(selected.program, envelope)
    assert.deepEqual(selected.limits, { modules:1, instructions:13, intrinsicAwaits:2, jobs:4, instances:1, arrays:1, arraySlots:1 })
    const reference = createOwnedResumeProgramReference(bytes), target = inspectOwnedResumeProgramCutAdapter(bytes, reader)
    const direct = createLinkedModuleStepper(envelope, scalarPort), prefix = [], evidence = []
    for (let step; (step = reference.step());) {
      evidence.push(step)
      prefix.push(direct.step())
      if (step.job[0] !== 'settle') {
        assert.throws(() => reference.result(), /pending owned continuation/)
        assert.throws(() => direct.result(), /still has queued/)
      }
    }
    assert.equal(direct.step(), null)
    assert.deepEqual(evidence, target.steps)
    assert.deepEqual(reference.result(), target.outcome)
    const checkpoints = evidence.filter(step => step.after.suspended).map(({after}) =>
      [after.suspended, after.pc, after.receiverField, after.arrays, after.publishable])
    const retained = [[cell('hole'), 1]]
    assert.deepEqual(checkpoints, [
      [[entry,5,1],6,7,retained,false],
      ...(mode === 'first-reject' ? [] : [[[entry,8,2],9,2,retained,false]]),
    ])
    const timeline = evidence.flatMap(s => s.events), last = evidence.at(-1).after
    assert.deepEqual(timeline.filter(e => e[0] === 'array-allocate'), [['array-allocate',cell('hole'),1]])
    assert.deepEqual(timeline.filter(e => e[0] === 'receiver-allocate'), [['receiver-allocate',cell('point'),1,7]])
    assert.deepEqual(timeline.filter(e => e[0] === 'receiver-write').map(e => [e[1],e[2],e[4]]),
      (mode === 'first-reject' ? [] : mode === 'second-reject' ? [2] : [2,0]).map(n => [cell('point'),1,n]))
    assert.deepEqual(timeline.filter(e => e[0] === 'spread').map(e => e[1]),
      Array(mode === 'first-reject' ? 0 : mode === 'second-reject' ? 1 : 2).fill(cell('hole')))
    assert.equal(last.pc, mode === 'first-reject' ? 6 : mode === 'second-reject' ? 9 : 13)
    assert.equal(last.publishable, reason === undefined)
    assert.deepEqual(last.outputs, [[cell('latest'), reason === undefined ? ['number',5] : ['uninitialized']]])
    const native = JSON.parse(execFileSync('node',['--max-old-space-size=32', fileURLToPath(new URL('native.mjs',fixtures)),mode],
      {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
    assert.deepEqual([native.trace,native.reason],[observations,reason])
    assert.deepEqual(target.outcome.effects.map(e => e[2]), observations.filter(x => typeof x === 'number'))
    assert.equal(target.outcome.result, native.output)
    assert.equal(target.outcome.rejection, reason)
    const witness = { format:linkedReplayWitnessFormat, envelope, prefix:JSON.parse(JSON.stringify(prefix)) }
    assert.deepEqual(replayLinkedModulePrefix(envelope,witness,scalarPort).result,direct.result())
    const malformed = witness.prefix.find(step => step.after.ownedSuspension?.occurrence === 2)
    if (malformed) {
      malformed.after.ownedSuspension.site = 5
      assert.throws(() => replayLinkedModulePrefix(envelope,witness,scalarPort),/mismatch/i)
    }
    assert.throws(() => encodeOwnedResumeProgramCut(envelope), /unsupported owned profile/)
    for (const edit of [
      p => { p.limits.intrinsicAwaits = 1 },
      p => { p.limits.jobs++ },
      p => { p.receipt = { module:entry,site:5,occurrence:2,value:12 } },
      p => { const ops=p.program.modules[0].steps; [ops[8],ops[9]]=[ops[9],ops[8]] },
      p => { p.program.modules[0].steps[7][1][2][1][1] = cell('unallocated') },
    ]) {
      const forged = readOwnedResumeProgramCut(bytes)
      edit(forged)
      const changed = new TextEncoder().encode(JSON.stringify(forged))
      assert.throws(() => createOwnedResumeProgramReference(changed), /Invalid owned resume Program/)
      assert.throws(() => inspectOwnedResumeProgramCutAdapter(changed,reader), /Invalid owned resume Program/)
    }
    cases.push({bytes,outcome:target.outcome})
  }
  const received = []
  class Endpoint extends RpcTarget {
    run(bytes) { received.push(bytes); return runOwnedResumeProgramCut(bytes,reader) }
  }
  const previous = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url),'https://fixture.invalid/owned-resume-program-cut')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/owned-resume-program-cut'))
    assert.deepEqual(await Promise.all(cases.map(({bytes})=>rpc.run(bytes))), cases.map(({outcome})=>outcome))
    assert.deepEqual(received,cases.map(({bytes})=>bytes))
  } finally {globalThis.fetch = previous}
})
