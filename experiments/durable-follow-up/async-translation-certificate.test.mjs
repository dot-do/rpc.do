import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { compileNamespaceSourceMapping } from './linked-source-manifest.mjs'
import { createLinkedModuleStepper } from './linked-module-envelope.mjs'
import { asyncOwnedCertificateFormat, createAsyncOwnedCertificate, verifyAsyncOwnedCertificate } from './async-translation-certificate.mjs'

const entry = './entry.mjs', owner = './left.mjs', sibling = './right.mjs'
const ids = { module: owner, factory: 'make', closure: 'work', result: 'sequence' }
const fixtures = new URL('./lexical-callable-fixtures/async-witness/', import.meta.url)
const sources = Object.fromEntries([entry, owner, sibling].map(url => [url, readFileSync(new URL(url, fixtures), 'utf8')]))
const source = sources[owner]
const compile = text => compileNamespaceSourceMapping({ ...sources, [owner]: text }, entry).envelope
const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
const repliesFor = (fulfilled, value) => [
  { owner, occurrence: 1, fulfilled, ...(fulfilled ? { value } : {}) },
  { owner: sibling, occurrence: 1, fulfilled: true, value: 9 },
]
const copy = value => JSON.parse(JSON.stringify(value))
function run(envelope, fulfilled, reply) {
  const machine = createLinkedModuleStepper(envelope, { exportRead, fixtureReplies: repliesFor(fulfilled, reply) })
  const steps = []
  for (let next; (next = machine.step());) steps.push(next)
  return { steps, result: machine.result() }
}

test('async induction checks await, scoped owned resume, lazy branches, and caller publication in order', () => {
  const envelope = compile(source), exact = JSON.stringify(envelope)
  const certificate = createAsyncOwnedCertificate(source, envelope, ids)
  assert.deepEqual(verifyAsyncOwnedCertificate(source, envelope, ids, copy(certificate)), {
    format: asyncOwnedCertificateFormat, claim: 'one-local-await-fulfill-integer-or-reject/1', checked: 10,
    location: { owner, closure: owner + ':work', site: 1 },
    scope: { capture: 'x', formal: 'delta', reply: 'reply' },
    write: { cell: owner + ':sequence', instruction: 4 },
  })
  assert.equal(JSON.stringify(envelope), exact)
  const [open, resume, write] = certificate.sequence
  assert.equal(source.slice(...open.span), 'await pause(1)')
  assert.equal(source.slice(...certificate.bindings[2][1]), 'reply')
  assert.equal(source.slice(...resume.span), 'return x += (delta < reply ? delta + 1 : reply + 10)')
  assert.equal(source.slice(...write.span), 'sequence = await work(2)')
  for (const edit of [
    p => { p.sequence.reverse() },
    p => { p.sequence[0].operand = [0, 2, 2] },
    p => { p.sequence[1].point[0] = sibling },
    p => { p.sequence[1].point[1] = owner + ':make' },
    p => { p.sequence[1].point[2] = 2 },
    p => { p.sequence[1].reply = 'delta' },
    p => { p.bindings[2][2] = p.bindings[1][2] },
    p => { p.sequence[1].proof.premises.reverse() },
    p => { p.sequence[2].instruction = 3 },
    p => { p.sequence[1].receipt = { owner, occurrence: 1, fulfilled: true, value: 4 } },
  ]) {
    const forged = copy(certificate)
    edit(forged)
    assert.throws(() => verifyAsyncOwnedCertificate(source, envelope, ids, forged), /Async owned certificate/)
  }
})

test('same-answer dormant branch, changed binding and invalid target location cannot reuse the proof', () => {
  const envelope = compile(source), certificate = createAsyncOwnedCertificate(source, envelope, ids)
  const changedSource = source.replace('reply + 10', 'reply + 11'), changed = compile(changedSource)
  const alternate = createAsyncOwnedCertificate(changedSource, changed, ids)
  verifyAsyncOwnedCertificate(changedSource, changed, ids, alternate)
  assert.equal(run(envelope, true, 4).result.output.value, run(changed, true, 4).result.output.value)
  assert.notEqual(run(envelope, true, 1).result.output.value, run(changed, true, 1).result.output.value)
  assert.throws(() => verifyAsyncOwnedCertificate(source, changed, ids, certificate), /expression rule mismatch/)
  assert.throws(() => verifyAsyncOwnedCertificate(changedSource, changed, ids, certificate), /expression anchor or immediate/)
  const renamedSource = source.replaceAll('reply', 'worked')
  const renamed = compile(renamedSource)
  verifyAsyncOwnedCertificate(renamedSource, renamed, ids, createAsyncOwnedCertificate(renamedSource, renamed, ids))
  assert.throws(() => verifyAsyncOwnedCertificate(renamedSource, renamed, ids, certificate), /lexical binding anchor mismatch/)
  for (const edit of [
    steps => { steps[0][2][3] = 2 },
    steps => { steps[4][2] = owner + ':make' },
    steps => { [steps[3], steps[4]] = [steps[4], steps[3]] },
  ]) {
    const forged = structuredClone(envelope)
    edit(forged.modules.find(m => m.url === owner).steps)
    assert.throws(() => verifyAsyncOwnedCertificate(source, forged, ids, certificate), /target continuation or caller/)
  }
})

test('existing runtime owns deliveries and caller write independently from the static proof', () => {
  const envelope = compile(source), certificate = createAsyncOwnedCertificate(source, envelope, ids)
  verifyAsyncOwnedCertificate(source, envelope, ids, certificate)
  for (const edit of [
    r => { r[0].owner = entry },
    r => { r[0].occurrence = 2 },
    r => { r[0].site = 1 }, // direct profile site is implicit, never client-selected
  ]) {
    const fixtureReplies = repliesFor(true, 4)
    edit(fixtureReplies)
    assert.throws(() => createLinkedModuleStepper(envelope, { exportRead, fixtureReplies }), /fixture replies/)
  }
  for (const [fulfilled, value] of [[true, 4], [true, 1], [false, 0]]) {
    const { steps, result } = run(envelope, fulfilled, value)
    const delivery = steps.findIndex(({ job }) => job.kind === 'deliver-namespace-fixture' && job.url === owner)
    const resume = steps.findIndex(({ job }) => job.kind === 'resume-async-closure' && job.url === owner)
    const caller = steps.findIndex(({ job }) => job.kind === 'resume-async-closure-caller' && job.url === owner)
    assert(delivery < resume && resume < caller)
    assert.equal(steps[resume].job.closure, owner + ':work')
    assert.equal(steps[resume].job.occurrence, 1)
    assert.equal(steps[resume].job.site, undefined)
    const writes = k => steps.flatMap(({ signals }, index) => signals.filter(s => s.module === owner && s.kind === k).map(s => [index, s]))
    assert.deepEqual(writes('write-parameter-cell').map(([index, s]) => [index, s.reads]),
      fulfilled ? [[resume, value === 4 ? ['argument', 'reply', 'argument'] : ['argument', 'reply', 'reply']]] : [])
    assert.deepEqual(writes('write-async-closure-result').map(([index, s]) => [index, s.cell]),
      fulfilled ? [[caller, owner + ':sequence']] : [])
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', fixtures)),
      fulfilled ? 'success' : 'reject', String(value)], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const trace = result.trace.map(([, observed]) => observed)
    assert.deepEqual({ trace, ...(fulfilled ? { latest: result.output.value } : { reason: 'fixture' }) },
      { trace: native.trace, ...(fulfilled ? { latest: native.latest } : { reason: native.reason }) })
  }
})
