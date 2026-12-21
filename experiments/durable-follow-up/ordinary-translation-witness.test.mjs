import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { compileNamespaceSourceMapping } from './linked-source-manifest.mjs'
import { createLinkedModuleStepper } from './linked-module-envelope.mjs'
import { createOrdinaryTranslationWitness, verifyOrdinaryTranslationWitness } from './ordinary-translation-witness.mjs'

test('independent typed relation checks source, emitted callable and claimed spans before the runner starts', () => {
  const module = './entry.mjs', selector = { module, binding: 'f' }
  const fixtures = new URL('./lexical-callable-fixtures/ordinary-witness/', import.meta.url)
  const sources = Object.fromEntries([module, './side.mjs'].map(name => [name, readFileSync(new URL(name, fixtures), 'utf8')]))
  const source = sources[module]
  const { envelope } = compileNamespaceSourceMapping(sources, module)
  const witness = createOrdinaryTranslationWitness(source, envelope, selector)
  assert.deepEqual(witness.rows.map(({ rule, op }) => [rule, op]), [
    ['ConstantBody', 'let'], ['Sum', 'add'], ['Formal', 'argument'], ['Decimal', 'number'],
    ['Select', 'choose'], ['LessThan', 'less'], ['Formal', 'argument'], ['Decimal', 'number'],
    ['Sum', 'add'], ['ScopedRead', 'local'], ['Decimal', 'number'],
    ['Sum', 'add'], ['ScopedRead', 'local'], ['Decimal', 'number'],
  ])
  assert.equal(source.slice(...witness.rows[4].span), 'n < 3 ? pivot + 5 : pivot + 7')
  const supplied = JSON.parse(JSON.stringify(witness))
  assert.deepEqual(verifyOrdinaryTranslationWitness(source, envelope, selector, supplied), witness)
  for (const key of ['path', 'span', 'type', 'op', 'immediate']) {
    const forged = structuredClone(supplied)
    forged.rows[4][key] = key === 'path' || key === 'span' ? [0, 0] : 'wrong'
    assert.throws(() => verifyOrdinaryTranslationWitness(source, envelope, selector, forged), /witness mismatch/)
  }
  const forged = structuredClone(envelope)
  const tree = forged.modules.find(m => m.url === module).steps[witness.instruction][2][1][3]
  ;[tree[2], tree[3]] = [tree[3], tree[2]]
  assert.throws(() => verifyOrdinaryTranslationWitness(source, forged, selector, supplied), /target relation mismatch/)
  assert.throws(() => verifyOrdinaryTranslationWitness(source.replace('pivot + 7', 'pivot + 8'), envelope, selector, supplied), /target relation mismatch/)
  const changed = { ...sources, [module]: source.replace('pivot + 7', 'pivot + 8') }
  const changedEnvelope = compileNamespaceSourceMapping(changed, module).envelope
  assert.throws(() => verifyOrdinaryTranslationWitness(changed[module], changedEnvelope, selector, supplied), /witness mismatch/)
  assert.throws(() => verifyOrdinaryTranslationWitness(source.replace('n + 2', 'pivot + 2'), envelope, selector, supplied), /source expression grammar/)
  assert.throws(() => verifyOrdinaryTranslationWitness(source.replace('n < 3', 'n + 3'), envelope, selector, supplied), /conditional premises/)
  const machine = createLinkedModuleStepper(envelope, { exportRead: { module, export: 'latest', cell: module + ':latest', type: 'number' } })
  while (machine.step()) {}
  const outcome = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', fixtures)), 'entry'], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: outcome.trace.map(([, v]) => v), latest: outcome.output.value }, native)
  assert.deepEqual(native, { trace: [9, 7], latest: 12 })
})
