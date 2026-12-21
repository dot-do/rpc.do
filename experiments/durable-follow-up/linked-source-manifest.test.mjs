import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { compileNamespaceSourceMapping, verifyNamespaceSourceMapping, linkedSourceMappingFormat } from './linked-source-manifest.mjs'
import { runLinkedModuleEnvelope, describeLinkedModuleCapability, linkedNamespaceJsonCapability } from './linked-module-envelope.mjs'

test('recompiled source statements map to checked linked await and JSON sites without granting authority', () => {
  const dir = new URL('./namespace-async-fixtures/manifest/', import.meta.url)
  const sources = Object.fromEntries(['entry.mjs', 'rated.mjs', 'barrel.mjs', 'priced.mjs', 'side.mjs', 'settings.json'].map((name) => [
    './' + name, readFileSync(new URL(name, dir), 'utf8'),
  ]))
  const entry = './entry.mjs'
  const pair = compileNamespaceSourceMapping(sources, entry)
  assert.equal(pair.manifest.format, linkedSourceMappingFormat)
  assert.equal(pair.manifest.capability, linkedNamespaceJsonCapability)
  assert.equal(describeLinkedModuleCapability(pair.envelope).namespaceFeatures.suspension, 'owned-parallel-awaits')
  assert.equal(Object.hasOwn(pair.envelope, 'manifest'), false)
  assert.equal(Object.hasOwn(pair.envelope, 'sourceSites'), false)
  const stable = compileNamespaceSourceMapping(Object.fromEntries(Object.entries(sources).reverse()), entry)
  assert.deepEqual(stable, pair)
  const sites = pair.manifest.sites
  assert.deepEqual(sites.map(({ module, kind, statement }) => [module, kind, statement]), [
    ['./priced.mjs', 'json-import', 0], ['./priced.mjs', 'json-read', 1], ['./priced.mjs', 'await', 4],
    ['./rated.mjs', 'json-import', 0], ['./rated.mjs', 'json-read', 1], ['./rated.mjs', 'await', 4],
  ])
  for (const site of sites) {
    const text = sources[site.module].slice(site.start, site.end)
    if (site.kind === 'await') {
      assert.equal(text, 'await pause(1);')
      assert.equal(site.owner, site.module)
      assert.equal(pair.envelope.modules.find(({ url }) => url === site.module).steps[site.instruction][0], 'pause')
    } else if (site.kind === 'json-import') {
      assert.match(text, /with \{ type: 'json' \}/)
      assert.deepEqual(pair.envelope.host.imports[site.importIndex], [site.module, site.target, site.attribute, site.binding])
    } else {
      assert.match(text, /cfg\.count/)
      assert.equal(site.target, './settings.json')
    }
  }
  assert.deepEqual(verifyNamespaceSourceMapping(sources, entry, JSON.parse(JSON.stringify(pair))), pair.manifest)
  const relocated = structuredClone(pair)
  relocated.manifest.sites[0].start++
  assert.throws(() => verifyNamespaceSourceMapping(sources, entry, relocated), /site mismatch/)
  const fakeOwner = structuredClone(pair)
  fakeOwner.manifest.sites.find(({ kind }) => kind === 'await').owner = './side.mjs'
  assert.throws(() => verifyNamespaceSourceMapping(sources, entry, fakeOwner), /site mismatch/)
  const changedBytes = { ...sources, './settings.json': '{"count":5}' }
  assert.throws(() => verifyNamespaceSourceMapping(changedBytes, entry, pair), /envelope mismatch/)
  const changedOffset = { ...sources, './priced.mjs': '// shift tracked positions\n' + sources['./priced.mjs'] }
  assert.throws(() => verifyNamespaceSourceMapping(changedOffset, entry, pair), /site mismatch/)
  assert.throws(() => runLinkedModuleEnvelope(pair.envelope, { manifest: pair.manifest }), /Invalid owned namespace fixture replies/)
  const fixtureReplies = ['./rated.mjs', './priced.mjs'].map((owner) => ({ owner, occurrence: 1, fulfilled: true }))
  const options = { fixtureReplies, exportRead: {
    module: entry, export: 'latest-price', cell: './priced.mjs:price', type: 'number',
  } }
  const output = runLinkedModuleEnvelope(pair.envelope, options)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('./namespace-async-fixtures/native-parallel.mjs', import.meta.url)), 'reverse', 'manifest'],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: output.trace.map(([, value]) => value), latest: output.output.value },
    { trace: native.trace, latest: native.latest })
})
