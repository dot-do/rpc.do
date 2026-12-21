import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { compileNamespaceSourceMapping } from './linked-source-manifest.mjs'
import { createLinkedModuleStepper } from './linked-module-envelope.mjs'
import {
  deriveInlineOrdinaryDiagnostic, inlineOrdinaryDiagnosticFormat, verifyInlineOrdinaryDiagnostic,
} from './inline-graphdl-certificate.mjs'

if (!process.env.INLINE_PROGRAM_FIXTURE_ROOT || !process.env.INLINE_PROGRAM_YAML)
  throw Error('Provide the original GraphDL experiment dependencies described in INLINE-GRAPHDL.md')
const { readSource } = await import(pathToFileURL(resolve(process.env.INLINE_PROGRAM_FIXTURE_ROOT, 'contract.mjs')))
const { parse } = await import(pathToFileURL(resolve(process.env.INLINE_PROGRAM_YAML)))
const reader = { parse, readSource }
const fixtures = new URL('./inline-ordinary-fixtures/', import.meta.url)
const yaml = readFileSync(new URL('choose.yaml', fixtures), 'utf8')
const direct = readFileSync(new URL('entry.mjs', fixtures), 'utf8')
const chosen = { entry: './entry.mjs', functionName: 'choose' }
const select = { exportRead: { module: chosen.entry, export: 'latest', cell: chosen.entry + ':latest', type: 'number' } }

test('original GraphDL YAML code-as-data extracts exact ordinary source and certifies the same linked artifact', () => {
  const original = deriveInlineOrdinaryDiagnostic(yaml, chosen, reader)
  assert.equal(original.format, inlineOrdinaryDiagnosticFormat)
  assert.equal(original.normalizedSource, direct.slice(0, direct.indexOf('\nobserve')))
  assert.equal(original.normalizedSource, readSource(parse(yaml)))
  assert.deepEqual(verifyInlineOrdinaryDiagnostic(yaml, chosen, reader, JSON.parse(JSON.stringify(original))), {
    format: 'portable-ordinary-pure-certificate/1', claim: 'one-argument-f64-small-integer/1', checked: 14,
  })
  const directArtifact = compileNamespaceSourceMapping({ [chosen.entry]: direct }, chosen.entry).envelope
  assert.equal(JSON.stringify(original.envelope), JSON.stringify(directArtifact))
  const reference = createLinkedModuleStepper(original.envelope, select)
  while (reference.step()) {}
  const output = reference.result()
  assert.deepEqual(output.trace, [[chosen.entry, 7]])
  assert.equal(output.output.value, 12)

  // Two distinct YAML text encodings share the same parsed code string.
  // Changing the literal chomp, by contrast, changes normalized identity.
  const crlf = yaml.replaceAll('\n', '\r\n')
  assert.notEqual(crlf, yaml)
  assert.deepEqual(deriveInlineOrdinaryDiagnostic(crlf, chosen, reader), original)
  verifyInlineOrdinaryDiagnostic(crlf, chosen, reader, original)
  const strip = yaml.replace('source: |', 'source: |-')
  const stripped = deriveInlineOrdinaryDiagnostic(strip, chosen, reader)
  assert.equal(stripped.normalizedSource + '\n', original.normalizedSource)
  assert.equal(JSON.stringify(stripped.envelope), JSON.stringify(original.envelope))
  assert.throws(() => verifyInlineOrdinaryDiagnostic(strip, chosen, reader, original), /normalized source identity mismatch/)
})

test('invalid metadata, unsupported code, and stale proof fail before effects', () => {
  const saved = globalThis.fetch
  let accesses = 0
  globalThis.fetch = () => { ++accesses; throw Error('No diagnostic host effects') }
  try {
    const original = deriveInlineOrdinaryDiagnostic(yaml, chosen, reader)
    for (const selected of [{ ...chosen, entry: './other.mjs' }, { ...chosen, functionName: 'other' }])
      assert.throws(() => deriveInlineOrdinaryDiagnostic(yaml, selected, reader), /entry or function selector/)
    assert.throws(() => deriveInlineOrdinaryDiagnostic(yaml.replace('name: choose', 'name: other'), chosen, reader), /declaration/)
    assert.throws(() => deriveInlineOrdinaryDiagnostic(yaml.replace('language: typescript', 'language: python'), chosen, reader), /declaration/)
    assert.throws(() => deriveInlineOrdinaryDiagnostic(yaml + '    language: javascript\n', chosen, reader), /keys must be unique|duplicate/i)
    assert.throws(() => deriveInlineOrdinaryDiagnostic(yaml + '      globalThis.fetch("https://fixture.invalid")\n', chosen, reader), /one inline declaration/)
    assert.throws(() => deriveInlineOrdinaryDiagnostic(yaml.replace('pivot + 7', 'globalThis.fetch("https://fixture.invalid")'), chosen, reader), /source expression grammar/)
    const after = yaml.replace('pivot + 7', 'pivot + 8')
    const fresh = deriveInlineOrdinaryDiagnostic(after, chosen, reader)
    assert.throws(() => verifyInlineOrdinaryDiagnostic(after, chosen, reader, original), /normalized source identity mismatch/)
    const stale = { ...fresh, certificate: original.certificate }
    assert.throws(() => verifyInlineOrdinaryDiagnostic(after, chosen, reader, stale), /pure certificate/)
    const mutated = structuredClone(original)
    mutated.envelope.modules[0].steps[2][2][2] = 0
    assert.throws(() => verifyInlineOrdinaryDiagnostic(yaml, chosen, reader, mutated), /caller harness/)
    const foreign = structuredClone(original)
    foreign.envelope.modules[0].requests.push('./unknown.mjs')
    assert.throws(() => verifyInlineOrdinaryDiagnostic(yaml, chosen, reader, foreign), /target vector|target scope/)
    assert.equal(accesses, 0)
  } finally { globalThis.fetch = saved }
})
