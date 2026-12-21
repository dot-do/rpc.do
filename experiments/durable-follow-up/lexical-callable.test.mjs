import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compileNamespaceSourceMapping, verifyNamespaceSourceMapping } from './linked-source-manifest.mjs'
import { runLinkedModuleEnvelope, requiredLinkedEnvelopeCapability } from './linked-module-envelope.mjs'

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
