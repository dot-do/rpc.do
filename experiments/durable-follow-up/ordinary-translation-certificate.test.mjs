import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { compileNamespaceSourceMapping } from './linked-source-manifest.mjs'
import { runBoundedOrdinaryCall } from './bounded-recursion.mjs'
import {
  createOrdinaryPureCertificate, ordinaryPureCertificateFormat, verifyOrdinaryPureCertificate,
} from './ordinary-translation-certificate.mjs'

const selector = { module: './entry.mjs', binding: 'f' }
const base = new URL('./lexical-callable-fixtures/ordinary-witness/', import.meta.url)
const original = Object.fromEntries(['./entry.mjs', './side.mjs'].map(name => [name, readFileSync(new URL(name, base), 'utf8')]))
const compile = (source = original[selector.module]) => compileNamespaceSourceMapping({ ...original, [selector.module]: source }, selector.module).envelope
const copy = record => JSON.parse(JSON.stringify(record))
const emitted = (envelope, certificate) => envelope.modules.find(m => m.url === selector.module).steps[certificate.instruction][2]

test('pure certificate consumes ordered expression premises with distinct formal and initialized local slots', () => {
  const source = original[selector.module], envelope = compile(), bytes = JSON.stringify(envelope)
  const certificate = createOrdinaryPureCertificate(source, envelope, selector)
  assert.deepEqual(verifyOrdinaryPureCertificate(source, envelope, selector, copy(certificate)), {
    format: ordinaryPureCertificateFormat, claim: 'one-argument-f64-small-integer/1', checked: 14,
  })
  assert.equal(certificate.formal, 'n')
  assert.equal(certificate.proof.datum, 'pivot')
  const [init, choice] = certificate.proof.premises
  assert.deepEqual(init.premises.map(({ rule, operand }) => [rule, operand]), [
    ['formal', [1, 2, 1]], ['literal', [1, 2, 2]],
  ])
  assert.deepEqual(choice.premises.map(({ rule }) => rule), ['less-ltr', 'add-ltr', 'add-ltr'])
  assert.equal(JSON.stringify(envelope), bytes)
  for (const mutate of [
    proof => { proof.formal = 'pivot' },
    proof => { proof.claim = 'all-javascript' },
    proof => { proof.instruction++ },
    proof => { proof.proof.rule = 'unknown-scope' },
    proof => { proof.proof.premises[0].premises.reverse() },
    proof => { proof.proof.premises[1].premises[1].datum = 0 },
    proof => { proof.proof.premises[1].premises[1].premises.pop() },
    proof => { proof.proof.premises[0].operand = [1, 3] },
    proof => { Object.defineProperty(proof.proof, 'datum', { enumerable: true, get() { assert.fail('read accessor') } }) },
  ]) {
    const proof = copy(certificate)
    mutate(proof)
    assert.throws(() => verifyOrdinaryPureCertificate(source, envelope, selector, proof), /Ordinary pure certificate/)
  }
  for (const mutate of [
    root => { [root[2][1], root[2][2]] = [root[2][2], root[2][1]] }, // addition commutes here; proof does not
    root => { [root[3][2], root[3][3]] = [root[3][3], root[3][2]] },
    root => { root[3][1][2][1] = 2 },
    root => { root[3][3][1][1] = 'n' },
    root => { root[2] = ['local', 'pivot'] },
  ]) {
    const forged = structuredClone(envelope)
    mutate(emitted(forged, certificate)[1])
    assert.throws(() => verifyOrdinaryPureCertificate(source, forged, selector, certificate), /certificate|target relation mismatch/)
  }
  const altered = source.replace('pivot + 7', 'pivot + 8')
  const newer = compile(altered)
  assert.throws(() => verifyOrdinaryPureCertificate(altered, newer, selector, certificate), /certificate/)
  assert.throws(() => createOrdinaryPureCertificate(source.replace('n + 2', 'pivot + 2'), envelope, selector), /source expression grammar/)
})

test('current bounded evaluator matches vetted native pure controls, including both selected branches', () => {
  const source = original[selector.module], envelope = compile()
  const certificate = createOrdinaryPureCertificate(source, envelope, selector)
  const callable = emitted(envelope, certificate)
  const compare = val => runBoundedOrdinaryCall('./entry.mjs:f', callable, () => assert.fail('Unexpected external call'), val, 1)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native-pure.mjs', base))], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  const modeled = [-0, 0, 1, 2, 3].map(val => {
    const { result, events } = compare(val)
    return [result, events.find(([kind]) => kind === 'branch')[2]]
  })
  assert.deepEqual(modeled, native)
  assert.deepEqual(native, [[7, true], [7, true], [8, true], [9, true], [12, false]])
})

test('structural Number equality rejects stale signed-zero IR despite ordinary equality', () => {
  const source = original[selector.module].replace('n + 2', '0')
  const envelope = compile(source), certificate = createOrdinaryPureCertificate(source, envelope, selector)
  const forged = structuredClone(envelope)
  emitted(forged, certificate)[1][2][1] = -0
  assert.throws(() => verifyOrdinaryPureCertificate(source, forged, selector, certificate), /literal mismatch/)
  const abrupt = new URL('../ordinary-witness-abrupt/entry.mjs', base)
  const abruptSource = readFileSync(abrupt, 'utf8')
  assert.throws(() => createOrdinaryPureCertificate(abruptSource, compile(abruptSource), selector), /unsupported pure grammar/)
})
