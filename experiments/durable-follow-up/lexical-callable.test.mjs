import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compileNamespaceSourceMapping, verifyNamespaceSourceMapping } from './linked-source-manifest.mjs'
import { runLinkedModuleEnvelope, requiredLinkedEnvelopeCapability, createLinkedModuleStepper, replayLinkedModulePrefix, linkedReplayWitnessFormat } from './linked-module-envelope.mjs'

test('same nullary body closes over two owned cells; a namespace route invokes the original closure', () => {
  const files = new URL('./lexical-callable-fixtures/', import.meta.url)
  const sources = Object.fromEntries(['entry', 'a', 'b'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const entry = './entry.mjs'
  const paired = compileNamespaceSourceMapping(sources, entry)
  const { envelope } = paired
  assert.match(requiredLinkedEnvelopeCapability(envelope), /\+lexical-callable$/)
  const expected = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files))], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(expected, { trace: [7, 11, 7], answer: 11 })
  const observed = runLinkedModuleEnvelope(envelope, { exportRead: { module: entry, export: 'answer', type: 'number', cell: entry + ':answer' } })
  assert.deepEqual({ trace: observed.trace.map(([, value]) => value), answer: observed.output.value }, expected)
  const verified = verifyNamespaceSourceMapping(sources, entry, paired)
  assert.deepEqual(verified.sites.filter(({ kind }) => kind === 'callable-capture').map(({ capture }) => capture),
    ['./a.mjs:closed', './b.mjs:closed'])
  const forged = structuredClone(envelope)
  forged.modules.find(({ url }) => url === './a.mjs').steps.find(([tag]) => tag === 'eval-default-callable')[2][1] = './b.mjs:closed'
  assert.throws(() => runLinkedModuleEnvelope(forged), /Invalid linked defining/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, './a.mjs': sources['./a.mjs'].replace('const', 'let') }, entry), /immutable scalar capture/)
})

test('one lexical factory creates fresh parameter cells and re-export preserves callable identity', () => {
  const files = new URL('./lexical-callable-fixtures/factory/', import.meta.url)
  const sources = Object.fromEntries(['entry', 'maker', 'bridge'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const entry = './entry.mjs'
  const paired = compileNamespaceSourceMapping(sources, entry)
  const { envelope } = paired
  assert.match(requiredLinkedEnvelopeCapability(envelope), /\+parameter-factory$/)
  const expected = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files))], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(expected, { trace: [true, true, false, 7, 11, 7], answer: 7 })
  const observed = runLinkedModuleEnvelope(envelope, { exportRead: { module: entry, export: 'answer', type: 'number', cell: entry + ':answer' } })
  assert.deepEqual({ trace: observed.trace.map(([, value]) => value), answer: observed.output.value }, expected)
  const sites = verifyNamespaceSourceMapping(sources, entry, paired).sites
  assert.deepEqual(sites.filter(({ kind }) => kind === 'factory-call').map(({ factory }) => factory),
    Array(3).fill('./maker.mjs:make'))
  const forged = structuredClone(envelope)
  const ops = forged.modules.find(({ url }) => url === './maker.mjs').steps
  ;[ops[0], ops[1]] = [ops[1], ops[0]]
  assert.throws(() => runLinkedModuleEnvelope(forged), /previously initialized owned linked factory/)
})

test('a defining module cannot invoke an uninitialized closure', () => {
  const files = new URL('./lexical-callable-fixtures/tdz/', import.meta.url)
  const sources = Object.fromEntries(['entry'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const { envelope } = compileNamespaceSourceMapping(sources, './entry.mjs')
  const expected = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files))], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(expected, { trace: [], error: 'ReferenceError' })
  assert.deepEqual(runLinkedModuleEnvelope(envelope), { status: expected.error, trace: expected.trace })
})

test('mutable parameter cells are independently owned and replay checks identity at equal numeric values', () => {
  const files = new URL('./lexical-callable-fixtures/mutable/', import.meta.url)
  const sources = Object.fromEntries(['entry', 'maker', 'bridge'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const entry = './entry.mjs', paired = compileNamespaceSourceMapping(sources, entry)
  const { envelope } = paired
  const options = { exportRead: { module: entry, export: 'answer', type: 'number', cell: entry + ':answer' } }
  assert.match(requiredLinkedEnvelopeCapability(envelope), /\+mutable-parameter-factory$/)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files))], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(native, { trace: [10, 10, 13], answer: 13 })
  const stepper = createLinkedModuleStepper(envelope, options), first = stepper.step()
  const result = stepper.result()
  assert.deepEqual({ trace: result.trace.map(([, value]) => value), answer: result.output.value }, native)
  const writes = first.signals.filter(({ kind }) => kind === 'write-parameter-cell')
  assert.deepEqual(writes.map(({ closure, before, after }) => [closure, before, after]),
    [['./maker.mjs:first', 7, 10], ['./maker.mjs:second', 7, 10],
      ['./maker.mjs:first', 10, 13], ['./maker.mjs:second', 10, 13]])
  const witness = { format: linkedReplayWitnessFormat, envelope, prefix: [first] }
  assert.doesNotThrow(() => replayLinkedModulePrefix(envelope, witness, options))
  const forged = structuredClone(witness)
  const equal = forged.prefix[0].signals.filter(({ kind }) => kind === 'write-parameter-cell')
  ;[equal[0].closure, equal[1].closure] = [equal[1].closure, equal[0].closure]
  assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
  assert.deepEqual(verifyNamespaceSourceMapping(sources, entry, paired).sites.find(({ kind }) => kind === 'factory-create').captureWrite,
    { operation: 'add', delta: 3 })
})
