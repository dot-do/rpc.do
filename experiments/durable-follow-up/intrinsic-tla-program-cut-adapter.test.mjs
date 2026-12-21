import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph } from './static-esm-graph.mjs'
import { createLinkedModuleStepper, lowerLinkedModuleEnvelope } from './linked-module-envelope.mjs'
import { inspectIntrinsicTlaProgramCutAdapter, runIntrinsicTlaProgramCut } from './intrinsic-tla-program-cut-adapter.mjs'

if (!process.env.ORDINARY_PROGRAM_CUT_ROOT) throw Error('Provide the paired primitives Program cut described in INLINE-GRAPHDL.md')
const { readIntrinsicTlaProgramCut, encodeIntrinsicTlaProgramCut, createIntrinsicTlaProgramReference } =
  await import(pathToFileURL(resolve(process.env.ORDINARY_PROGRAM_CUT_ROOT, 'intrinsic-tla-program-cut.mjs')))
const reader = { readIntrinsicTlaProgramCut }
const fixtures = new URL('./intrinsic-tla-program-fixtures/', import.meta.url)
const entry = './entry.mjs', core = './core.mjs', owner = './await.mjs', side = './side.mjs'
const port = { exportRead: { module: entry, export: 'latest', cell: core + ':outcome', type: 'number' } }
const source = kind => Object.fromEntries([entry, core, owner, side].map(id => [id, readFileSync(new URL(kind + '/' + id, fixtures), 'utf8')]))
const compile = sources => lowerLinkedModuleEnvelope(compileStaticGraph(sources, entry, { asyncDag: 'intrinsic-bind-scc', namespaces: true }))

test('same intrinsic Program bytes preserve suspension, held reference, separate settlement and public observation', async () => {
  const cases = []
  for (const mode of ['success', 'rejection']) {
    const envelope = compile(source(mode)), bytes = encodeIntrinsicTlaProgramCut(envelope)
    assert.deepEqual(readIntrinsicTlaProgramCut(bytes).program, envelope)
    const primitives = createIntrinsicTlaProgramReference(bytes)
    const rpc = inspectIntrinsicTlaProgramCutAdapter(bytes, reader)
    const direct = createLinkedModuleStepper(envelope, port), fulfilled = mode === 'success'
    const collected = []
    for (const tag of ['start', 'resume', 'settle']) {
      const step = primitives.step()
      assert.equal(step.job[0], tag)
      assert.equal(direct.step().job.kind, tag)
      collected.push(step)
      if (tag !== 'settle') {
        assert.throws(() => primitives.result(), /pending intrinsic reaction/)
        assert.throws(() => direct.result(), /still has queued jobs/)
      }
    }
    assert.equal(primitives.step(), null)
    assert.equal(direct.step(), null)
    assert.deepEqual(collected, rpc.steps)
    assert.deepEqual(primitives.result(), rpc.outcome)
    const [start, resume, settle] = collected
    assert.deepEqual(start.after, { queue: [['resume', owner, 1, fulfilled, 7]],
      binding: ['uninitialized'], dependent: ['uninitialized'], publishable: false })
    assert.deepEqual(start.events, [
      ['observe', owner, 1], ['open', owner, 1, owner + ':ready'],
      ['enqueue', 'resume', owner, 1, fulfilled, 7], ['init', side, side + ':mark', 9],
      ['reference', side, side + ':mark', 9], ['observe', side, 9],
    ])
    assert.deepEqual(resume.after.binding, fulfilled ? ['number', 7] : ['uninitialized'])
    assert.deepEqual(resume.after.dependent, ['uninitialized'])
    assert.equal(resume.after.publishable, false)
    assert.equal(settle.after.publishable, fulfilled)
    assert.deepEqual(settle.events, fulfilled ? [
      ['settle', owner, true], ['reference', core, owner + ':ready', 7], ['init', core, core + ':outcome', 7],
      ['reference', core, core + ':outcome', 7], ['observe', core, 7], ['reference', entry, core + ':outcome', 7],
      ['observe', entry, 7], ['publish', entry, 'latest', core + ':outcome', 7],
    ] : [['settle', owner, false, 7]])
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', fixtures)),
      mode], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const { effects, ...terminal } = rpc.outcome
    assert.deepEqual({ ...terminal, seen: effects.map(e => e[2]) }, native)
    assert.throws(() => createLinkedModuleStepper(envelope, { ...port, pendingReplies: [{ owner, occurrence: 1, fulfilled, value: 7 }] }),
      /Unexpected|Invalid|profile/i)
    cases.push({ bytes, outcome: rpc.outcome })
  }

  const observed = []
  class Endpoint extends RpcTarget {
    run(bytes) {
      observed.push(bytes)
      return runIntrinsicTlaProgramCut(bytes, reader)
    }
  }
  const previous = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/intrinsic-tla-program-cut')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/intrinsic-tla-program-cut'))
    assert.deepEqual(await Promise.all(cases.map(({ bytes }) => rpc.run(bytes))), cases.map(({ outcome }) => outcome))
    assert.deepEqual(observed, cases.map(({ bytes }) => bytes))
  } finally { globalThis.fetch = previous }
})

test('typed intrinsic profile rejects foreign replies, budgets, replacement locations and unowned references', () => {
  const sources = source('success'), original = encodeIntrinsicTlaProgramCut(compile(sources))
  for (const edit of [
    p => { p.receipt = { owner, site: 1, value: 7 } },
    p => { p.limits.jobs++ },
    p => { p.effects[0][2]++ },
    p => { p.program.modules[0].steps[1][0] = 'pause' },
    p => { const ops = p.program.modules[0].steps; [ops[0], ops[1]] = [ops[1], ops[0]] },
    p => { p.program.modules[0].steps[1][2] = core + ':outcome' },
    p => { p.program.modules[1].steps[0][2][1] = side + ':mark' },
    p => { p.program.modules[2].requests.reverse() },
  ]) {
    const packet = readIntrinsicTlaProgramCut(original)
    edit(packet)
    const bytes = new TextEncoder().encode(JSON.stringify(packet))
    assert.throws(() => createIntrinsicTlaProgramReference(bytes), /Invalid intrinsic TLA Program/)
    assert.throws(() => inspectIntrinsicTlaProgramCutAdapter(bytes, reader), /Invalid intrinsic TLA Program/)
  }
  for (const form of ['Promise.resolve(outcome)', 'Promise.resolve({ then: null })', 'pause(1)'])
    assert.throws(() => compile({ ...sources, [owner]: sources[owner].replace('Promise.resolve(7)', form) }))
})
