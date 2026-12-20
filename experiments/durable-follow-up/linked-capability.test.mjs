import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { compileStaticGraph } from './static-esm-graph.mjs'
import { describeLinkedModuleCapability, describeLinkedChordCapability, linkedModuleDispatchFormat,
  linkedEnvelopeFormat, linkedEnvelopeQueuedCapability, linkedEnvelopeDynamicCapability, linkedEnvelopeDynamicAwaitCapability,
  linkedChordParallelFormat, lowerLinkedModuleEnvelope, requiredLinkedEnvelopeCapability, runLinkedModuleDispatch,
  runLinkedModuleEnvelope } from './linked-module-envelope.mjs'

function fixture(dir, mode, names, entry, options) {
  const base = new URL('./' + dir + '/', import.meta.url)
  const sources = Object.fromEntries(names.map((name) => ['./' + name,
    readFileSync(new URL(mode + '/' + name, base), 'utf8')]))
  return {
    envelope: lowerLinkedModuleEnvelope(compileStaticGraph(sources, './' + entry, options)),
    native: JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', base)), mode],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } })),
  }
}

test('common resolver re-derives mixed static, queued, bundle and chord profiles', () => {
  const bare = lowerLinkedModuleEnvelope(compileStaticGraph({
    './c.js': 'export const value = 1; observe(value);',
  }, './c.js', { asyncDag: 'queued' }))
  const list = [
    { envelope: bare, native: { status: 'ok', observed: [1] } },
    fixture('queued-esm-fixtures', 'resolve', ['a.js', 'b.js', 'c.js'], 'c.js', { asyncDag: 'queued' }),
    fixture('dynamic-esm-fixtures', 'success', ['setup.js', 'entry.mjs', 'data.mjs', 'unused.mjs'], 'entry.mjs', { dynamic: true }),
    fixture('deferred-await-fixtures', 'own', ['entry.mjs', 'target.mjs', 'slow.mjs', 'side.js', 'unused.mjs'], 'entry.mjs', { dynamic: 'queued' }),
    fixture('ring-esm-fixtures', 'parallel-ok', ['c.js', 'm0.js', 'm1.js', 'm2.js', 'm3.js', 'watch.js', 'sibling.js'],
      'c.js', { asyncDag: 'parallel-chord-cycle', namespaces: true }),
  ]
  const requests = list.map(({ envelope }) => ({ envelope, descriptor: describeLinkedModuleCapability(envelope) }))
  assert.deepEqual(requests.map(({ descriptor }) => [descriptor.capability, descriptor.family]), [
    [linkedEnvelopeFormat, 'static-dag'], [linkedEnvelopeQueuedCapability, 'static-dag'],
    [linkedEnvelopeDynamicCapability, 'bundle-import'], [linkedEnvelopeDynamicAwaitCapability, 'bundle-import'],
    [linkedChordParallelFormat, 'chord-scc'],
  ])
  assert.equal(describeLinkedChordCapability(list[4].envelope).capability, linkedChordParallelFormat)
  for (const [i, request] of requests.entries()) {
    assert.equal(request.descriptor.format, linkedModuleDispatchFormat)
    assert.equal(requiredLinkedEnvelopeCapability(request.envelope), request.descriptor.capability)
    const direct = runLinkedModuleEnvelope(request.envelope)
    assert.deepEqual(runLinkedModuleDispatch(request), direct)
    assert.deepEqual({ status: direct.status, observed: direct.trace.map(([, n]) => n) }, list[i].native)
  }
  const [bareRequest, queued, bundle] = requests
  assert.throws(() => runLinkedModuleDispatch({ ...bundle, descriptor: queued.descriptor }), /descriptor mismatch/)
  assert.throws(() => runLinkedModuleDispatch({ ...bareRequest, descriptor: { ...bareRequest.descriptor, future: 1 } }), /descriptor mismatch/)
  const crossed = structuredClone(bundle)
  crossed.envelope.modules.find(({ url }) => url === './entry.mjs').steps.push(['pause', 1])
  assert.throws(() => runLinkedModuleDispatch(crossed), /Modeled await must be in a deferred target dependency graph/)
})
