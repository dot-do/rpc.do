import ts from 'typescript'
import { lowerGenerator } from './portable-generator.mjs'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph } from './static-esm-graph.mjs'
import { createLinkedModuleStepper, describeLinkedModuleCapability, lowerLinkedModuleEnvelope, runLinkedModuleDispatch,
  linkedOwnedRecordFormat, linkedReplayWitnessFormat, replayLinkedModulePrefix } from './linked-module-envelope.mjs'

test('one owned lexical record substrate executes a handwritten IIFE and exact TypeScript enum and namespace-merge output', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url)
  const entry = './entry.mjs', state = './state.mjs'
  const read = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/owned-record'))
    for (const [mode, control, binding, writes] of [
      ['handwritten', 'handwritten', 'rack', [['row', 2], ['2', 'spare'], ['row', 7]]],
      ['emitted', 'enum', 'Tier', [['Base', 7], ['7', 'Base'], ['Ready', 8], ['8', 'Ready']]],
      ['merge/emitted', 'merge', 'Shelf', [['left', 7], ['right', 11]]],
    ]) {
      const sources = Object.fromEntries([entry, state].map(m => [m, readFileSync(new URL(mode + '/' + m.slice(2), base), 'utf8')]))
      if (mode === 'emitted') {
        assert.match(sources[state], /export var Tier;/)
        assert.match(sources[state], /Tier\[Tier\["Ready"\] = 8\] = "Ready";/)
        assert.throws(() => compileStaticGraph(sources, entry, { sourceRequests: true }))
      }
      const envelope = lowerLinkedModuleEnvelope(compileStaticGraph(sources, entry, { ownedRecords: true }))
      const descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, linkedOwnedRecordFormat)
      const stepper = createLinkedModuleStepper(envelope, read), records = []
      const before = stepper.snapshot().cells.find(cell => cell.id === state + ':' + binding).contents
      assert.equal(before.kind, mode !== 'handwritten' ? 'undefined' : 'uninitialized')
      for (let step; (step = stepper.step());) records.push(step)
      const actual = stepper.result()
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/' + control + '.mjs', base))],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual({ observed: actual.trace.map(([, v]) => v), latest: actual.output.value }, native)
      assert.deepEqual(await rpc.run({ descriptor, envelope }, read), actual)
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, read).result, actual)
      assert.deepEqual(records.flatMap(r => r.signals.filter(s => s.kind === 'owned-record-write')).map(s => [s.key, s.value.value]), writes)
      assert.throws(() => createLinkedModuleStepper(envelope, { exportRead: {
        module: state, export: binding, type: 'number', cell: state + ':' + binding,
      } }), /Export read cell provenance mismatch|Invalid export read descriptor/)
      const forged = structuredClone(envelope)
      const own = forged.modules.find(m => m.url === state).steps.find(op => op[0] === 'owned-record-iife')
      own[3][0][1] = ['owned-string', '__proto__']
      assert.throws(() => createLinkedModuleStepper(forged), /Invalid linked owned lexical record call/)
      assert.throws(() => compileStaticGraph({ ...sources, [entry]: sources[entry] + '\nobserve(' + binding + ')' },
        entry, { ownedRecords: true }), /Invalid module operand/)
      assert.throws(() => compileStaticGraph({ ...sources, [entry]: sources[entry] +
        ';\n(function (owned) { owned.row = 99; })(' + binding + ')' }, entry, { ownedRecords: true }),
      /Invalid owned lexical record call/)
    }
    const bad = {
      [entry]: 'export var table; (function (record) { observe(3); })(table);',
    }
    assert.throws(() => compileStaticGraph(bad, entry, { ownedRecords: true }), /Invalid owned lexical record call/)
    assert.throws(() => compileStaticGraph({
      [entry]: 'const table = {}; (function (owned) { owned[owned.missing] = 7; })(table);',
    }, entry, { ownedRecords: true }), /Invalid bounded owned record program/)
  } finally { globalThis.fetch = saved }
})

test('private lexical aliases share allocation across calls; independent records with equal fields do not', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url)
  const entry = './entry.mjs'
  const source = readFileSync(new URL('aliases/entry.mjs', base), 'utf8')
  const compile = text => lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: text }, entry, { ownedRecords: 'aliases' }))
  const envelope = compile(source)
  assert.equal(envelope.format, 'portable-linked-module-owned-record/2')
  const descriptor = describeLinkedModuleCapability(envelope)
  const read = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const stepper = createLinkedModuleStepper(envelope, read), records = []
  for (let step; (step = stepper.step());) records.push(step)
  const actual = stepper.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native/aliases.mjs', base))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ observed: actual.trace.map(([, v]) => v), latest: actual.output.value }, native)
  assert.deepEqual(native, { observed: [7, 11, 7], latest: 11 })
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, read).result, actual)
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, read), actual)
  } finally { globalThis.fetch = saved }
  const forged = structuredClone(envelope)
  forged.modules[0].steps.find(op => op[0] === 'owned-record-alias')[2] = entry + ':latest'
  assert.throws(() => createLinkedModuleStepper(forged), /Invalid linked owned alias source/)
  assert.throws(() => createLinkedModuleStepper({ ...envelope, format: linkedOwnedRecordFormat }), /Invalid linked private owned record alias/)
  assert.throws(() => compile(source.replace('const alias', 'export const alias')), /private owned record alias/)
  const withRemote = lowerLinkedModuleEnvelope(compileStaticGraph({
    './app.mjs': 'import { latest } from "./entry.mjs"; observe(latest);',
    [entry]: source,
  }, './app.mjs', { ownedRecords: 'aliases' }))
  withRemote.modules.find(m => m.url === './app.mjs').aliases[0][1] = entry + ':alias'
  assert.throws(() => createLinkedModuleStepper(withRemote), /Private owned alias cannot enter a name table/)
  assert.throws(() => compile(source + '\nobserve(alias)'), /Invalid module operand/)
  assert.throws(() => compile(source.replace('const alias', 'let alias')), /Invalid module operand/)
})

test('nested lexical record paths reuse children without escaping private references', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url)
  const entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = sources => lowerLinkedModuleEnvelope(compileStaticGraph(sources, entry, { ownedRecords: 'nested' }))
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    for (const [dir, control, owners, allocated, observed, latest] of [
      ['tree', 'tree', [entry], [['left', 'missing'], ['right', 'undefined']],
        [{ kind: 'undefined' }, { kind: 'undefined' }, 7, 7, 11], 11],
      ['nestedmerge/emitted', 'nestedmerge', [entry, './state.mjs'], [['Inner', 'missing']], [7, 11], 7],
    ]) {
      const sources = Object.fromEntries(owners.map(m => [m, readFileSync(new URL(dir + '/' + m.slice(2), base), 'utf8')]))
      const envelope = compile(sources), descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, 'portable-linked-module-owned-record/3')
      const stepper = createLinkedModuleStepper(envelope, port), records = []
      for (let step; (step = stepper.step());) records.push(step)
      const actual = stepper.result()
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/' + control + '.mjs', base))],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual(native, { observed, latest })
      assert.deepEqual({ observed: actual.trace.map(([, v]) => v), latest: actual.output.value }, native)
      const allocs = records.flatMap(r => r.signals.filter(s => s.value?.kind === 'owned-child'))
      assert.deepEqual(allocs.map(s => [s.key, s.value.replaced]), allocated)
      assert.equal(new Set(allocs.map(s => s.value.id)).size, allocated.length)
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
      const corrupt = JSON.parse(JSON.stringify(records))
      corrupt.flatMap(step => step.signals).find(signal => signal.value?.kind === 'owned-child').value.id += 500
      assert.throws(() => replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: corrupt }, port), /replay|prefix|witness/i)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
      const forged = structuredClone(envelope)
      forged.modules.find(m => m.url === entry).steps.find(s => s[0] === 'init')[2][2][1] = '__proto__'
      assert.throws(() => createLinkedModuleStepper(forged, port), /Invalid linked owned nested projection/)
      assert.throws(() => createLinkedModuleStepper({ ...envelope, format: 'portable-linked-module-owned-record/2' }), /Invalid linked owned lexical record call|Invalid observe|Invalid linked operand/)
    }
    const envelope = compile({ [entry]: 'const root={}; (o=>{ (c=>{c.v=1;})(o.child||(o.child={})); })(root); observe(root.child);' })
    const stepper = createLinkedModuleStepper(envelope)
    assert.throws(() => { while (stepper.step()); stepper.result() }, /Owned record cannot be observed as scalar/)
  } finally { globalThis.fetch = saved }
})

test('callable declarations have independent invocation and private own data on the same identity', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = sources => lowerLinkedModuleEnvelope(compileStaticGraph(sources, entry, { ownedRecords: 'callable' }))
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    for (const [dir, fixture, owners, observed, latest, calls] of [
      ['callable', 'callable', [entry], [4, 7, 9, 11], 12, [4, 9, 12]],
      ['functionmerge/emitted', 'functionmerge', [entry, './state.mjs'], [4, 7], 9, [4, 9]],
    ]) {
      const sources = Object.fromEntries(owners.map(m => [m, readFileSync(new URL(dir + '/' + m.slice(2), base), 'utf8')]))
      const envelope = compile(sources), descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, 'portable-linked-module-owned-record/4')
      const stepper = createLinkedModuleStepper(envelope, port), records = []
      assert.equal(stepper.snapshot().cells.find(c => c.id === (owners[1] ?? entry) + ':' + (owners[1] ? 'total' : 'run')).contents.kind,
        'owned-callable-record')
      for (let step; (step = stepper.step());) records.push(step)
      const actual = stepper.result()
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/' + fixture + '.mjs', base))],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual(native, { observed, latest })
      assert.deepEqual({ observed: actual.trace.map(([, v]) => v), latest: actual.output.value }, native)
      const signals = records.flatMap(r => r.signals).filter(s => ['owned-call', 'owned-record-write'].includes(s.kind))
      assert.deepEqual(signals.filter(s => s.kind === 'owned-call').map(s => s.argument), calls)
      assert.deepEqual(signals.map(s => s.kind === 'owned-call' ? ['call', s.argument] : ['write', s.value.value]),
        fixture === 'callable' ? [['call', 4], ['write', 7], ['call', 9], ['write', 11], ['call', 12]] : [['write', 7], ['call', 4], ['call', 9]])
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
      const forged = structuredClone(envelope)
      forged.modules.find(m => m.url === entry).steps.find(s => s[0] === 'init')[2][1] = entry + ':latest'
      assert.throws(() => createLinkedModuleStepper(forged, port), /Invalid linked owned call operand/)
      assert.throws(() => createLinkedModuleStepper({ ...envelope, format: 'portable-linked-module-owned-record/3' }), /Invalid linked owned record declaration/)
    }
    const foreign = compile({
      [entry]: 'import { run } from "./state.mjs"; observe(run(1));',
      './state.mjs': 'function secret(x){return x;} export function run(x){return x;}',
    })
    foreign.modules.find(m => m.url === entry).aliases[0][1] = './state.mjs:secret'
    assert.throws(() => createLinkedModuleStepper(foreign), /Linked foreign owned reference must be exported by its owner/)
    assert.throws(() => compile({ [entry]: 'const object={}; observe(object(1));' }), /Invalid owned call operand/)
    assert.throws(() => compile({ [entry]: 'function fn(x){return x;} observe(fn);' }), /Invalid module operand/)
    const envelope = compile({ [entry]: 'function fn(x){return x;} (f=>{f.length=7;})(fn);' })
    const stepper = createLinkedModuleStepper(envelope)
    assert.throws(() => { while (stepper.step()); stepper.result() }, /Intrinsic callable property outside owned profile/)
  } finally { globalThis.fetch = saved }
})

test('ordinary typed expression frames consume two arguments and only the selected lexical owned field', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = sources => lowerLinkedModuleEnvelope(compileStaticGraph(sources, entry, { ownedRecords: 'ordinary' }))
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    for (const [dir, fixture, owners, observed, latest, reads] of [
      ['ordinary', 'ordinary', [entry], [3, 11, 15], 18,
        [[entry + ':gain', 'offset', 7], [entry + ':other', 'offset', 11], [entry + ':gain', 'offset', 13]]],
      ['ordinary-typed/emitted', 'ordinary-typed', [entry, './state.mjs'], [3, 11], 12,
        [['./state.mjs:total', 'base', 7], ['./state.mjs:total', 'base', 7]]],
    ]) {
      const sources = Object.fromEntries(owners.map(m => [m, readFileSync(new URL(dir + '/' + m.slice(2), base), 'utf8')]))
      const envelope = compile(sources), descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, 'portable-linked-module-owned-record/5')
      if (fixture === 'ordinary') {
        const [gain, other] = envelope.modules[0].steps.filter(op => op[0] === 'owned-record-def' && op[2] === 'ordinary')
        assert.notEqual(gain[1], other[1])
        assert.deepEqual(gain[3], other[3])
      }
      const stepper = createLinkedModuleStepper(envelope, port), records = []
      for (let step; (step = stepper.step());) records.push(step)
      const actual = stepper.result()
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/' + fixture + '.mjs', base))],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual(native, { observed, latest })
      assert.deepEqual({ observed: actual.trace.map(([, v]) => v), latest: actual.output.value }, native)
      const frames = records.flatMap(r => r.signals).filter(s => s.kind === 'owned-ordinary-frame').map(s => s.event)
      assert.deepEqual(frames.filter(([kind]) => kind === 'owned-read').map(frame => frame.slice(1)), reads)
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
      const forged = structuredClone(envelope)
      forged.modules.find(m => m.url === entry).steps.find(s => s[0] === 'init')[2][2].pop()
      assert.throws(() => createLinkedModuleStepper(forged, port), /Invalid linked owned call operand/)
      assert.throws(() => createLinkedModuleStepper({ ...envelope, format: 'portable-linked-module-owned-record/4' }), /Invalid linked owned record declaration/)
    }
    assert.throws(() => compile({ [entry]: 'function f(a,b){return a+b;} observe(f(1));' }), /Invalid owned call operand/)
    assert.throws(() => compile({ [entry]: 'function f(a,f){return f.base;}' }), /Invalid ordinary parameter scope/)
    assert.throws(() => compile({ [entry]: 'function f(a,b){return a < b ? 0 : this.base;}' }), /Expected bounded expression tree/)
    assert.throws(() => compile({ [entry]: 'function f(a,b){return a < b ? 0 : other.base;}' }), /Expected bounded expression tree/)
  } finally { globalThis.fetch = saved }
})

test('owned member reference supplies its exact receiver; extracting preserves target but not strict this', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = source => lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: source }, entry, { ownedRecords: 'method' }))
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    for (const fixture of ['success', 'failure']) {
      const source = readFileSync(new URL('method/' + fixture + '.mjs', base), 'utf8')
      const envelope = compile(source), descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, 'portable-linked-module-owned-record/6')
      const stepper = createLinkedModuleStepper(envelope, port), records = []
      for (let step; (step = stepper.step());) records.push(step)
      const actual = stepper.result(), signals = records.flatMap(r => r.signals)
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/method.mjs', base)), fixture],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual(native, fixture === 'success' ? { trace: [11, 15, 3, 4, 3], latest: 16 } : { trace: [11, 3], error: 'TypeError' })
      assert.deepEqual({ trace: actual.trace.map(([, v]) => v), ...(actual.output ? { latest: actual.output.value } :
        { error: signals.find(s => s.kind === 'owned-method-throw')?.error }) }, native)
      const refs = signals.filter(s => s.kind === 'owned-member-reference')
      const reads = signals.filter(s => s.kind === 'owned-ordinary-frame' && s.event[0] === 'receiver-read')
      const detached = signals.find(s => s.kind === 'owned-method-extract')
      assert.equal(detached.target, refs[0].target)
      if (fixture === 'success') {
        assert.equal(refs[0].target, refs[1].target)
        assert.notEqual(refs[0].receiver, refs[1].receiver)
        assert.equal(refs[0].receiver, refs[2].receiver)
        assert.notEqual(refs[0].target, refs[2].target)
        assert.equal(refs[1].receiver, refs[3].receiver)
        assert.deepEqual(reads.map(s => s.event.slice(2)), [['level', 7], ['level', 11], ['level', 11]])
      } else {
        assert.equal(actual.status, 'SourceThrow')
        assert.equal(actual.output, undefined)
        assert.equal(refs.length, 1)
        assert.equal(reads.length, 1)
      }
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
      const forged = structuredClone(envelope)
      forged.modules[0].steps.find(s => s[0] === 'observe' && s[1][0] === 'owned-member-call')[1][1] = entry + ':latest'
      assert.throws(() => createLinkedModuleStepper(forged, port), /Invalid linked owned member call operand/)
      assert.throws(() => createLinkedModuleStepper({ ...envelope, format: 'portable-linked-module-owned-record/5' }),
        /Invalid linked owned record declaration/)
    }
    assert.throws(() => compile('function f(a,b){return a+b;} const owner={}; owner.run=f; observe(owner.run(1));'), /Invalid owned member call operand/)
    assert.throws(() => compile('function f(a,b){return a+b;} const owner=0; owner.run=f;'), /Invalid owned method installation/)
    assert.throws(() => compile('function f(a,b){return a+b;} observe(f.call(0,1));'), /Invalid owned member call operand/)
  } finally { globalThis.fetch = saved }
})

test('member GetValue precedes ordered owned argument effects; even a noncallable saved value evaluates arguments', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = source => lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: source }, entry, { ownedRecords: 'reference-arguments' }))
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    for (const fixture of ['distinct', 'equal', 'noncallable']) {
      const source = readFileSync(new URL('reference-arguments/' + fixture + '.mjs', base), 'utf8')
      const envelope = compile(source), descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, 'portable-linked-module-owned-record/7')
      const stepper = createLinkedModuleStepper(envelope, port), records = []
      for (let step; (step = stepper.step());) records.push(step)
      const actual = stepper.result(), signals = records.flatMap(r => r.signals)
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/reference-arguments.mjs', base)), fixture],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual(native, fixture === 'noncallable' ? { trace: [], error: 'TypeError' } :
        { trace: [15], latest: fixture === 'equal' ? 15 : 19 })
      assert.deepEqual({ trace: actual.trace.map(([, value]) => value), ...(actual.output ? { latest: actual.output.value } :
        { error: signals.find(s => s.kind === 'owned-method-throw')?.error }) }, native)
      const events = signals.filter(s => ['owned-member-reference', 'owned-argument-install', 'owned-argument-read',
        'owned-method-throw'].includes(s.kind) || s.kind === 'owned-ordinary-frame' && s.event[0] === 'enter')
      if (fixture === 'noncallable') {
        assert.deepEqual(events.map(s => s.kind), ['owned-member-reference', 'owned-argument-install', 'owned-method-throw'])
        assert.equal(events[0].target, null)
        assert.equal(actual.output, undefined)
      } else {
        assert.deepEqual(events.map(s => s.kind), ['owned-member-reference', 'owned-argument-install', 'owned-argument-read',
          'owned-argument-read', 'owned-ordinary-frame', 'owned-member-reference', 'owned-argument-read', 'owned-argument-read', 'owned-ordinary-frame'])
        assert.deepEqual(events.filter(e => e.kind === 'owned-argument-read').map(e => e.key), ['first', 'second', 'first', 'second'])
        assert.equal(events[0].receiver, events[5].receiver)
        assert.notEqual(events[0].target, events[1].target)
        assert.equal(events[1].target, events[5].target)
        assert.deepEqual([events[4].event[1], events[8].event[1]], [entry + ':old', entry + ':replacement'])
      }
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
      const malformed = structuredClone(envelope)
      malformed.modules[0].steps.find(s => s[0] === 'observe')[1][3][0][1][3] = entry + ':owner'
      assert.throws(() => createLinkedModuleStepper(malformed, port), /Invalid linked owned member call operand/)
      assert.throws(() => createLinkedModuleStepper({ ...envelope, format: 'portable-linked-module-owned-record/6' }),
        /Invalid linked owned member call operand/)
      assert.throws(() => compile(source.replace('(owner.run = replacement, owner.first)', '(owner.run = replacement)').replace(
        '(owner.run = replacement, 1)', '(owner.run = replacement)')), /Invalid owned member call operand/)
    }
  } finally { globalThis.fetch = saved }
})

test('abrupt later argument preserves earlier installation and never reaches IsCallable or a fresh frame', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const source = readFileSync(new URL('reference-arguments/abrupt.mjs', base), 'utf8')
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const envelope = lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: source }, entry, { ownedRecords: 'reference-arguments' }))
  assert.equal(envelope.format, 'portable-linked-module-owned-record/7')
  const descriptor = describeLinkedModuleCapability(envelope)
  const stepper = createLinkedModuleStepper(envelope, port), records = []
  for (let step; (step = stepper.step());) records.push(step)
  const actual = stepper.result(), signals = records.flatMap(r => r.signals)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native/member-abrupt.mjs', base))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  const phases = signals.filter(s => ['owned-member-reference', 'owned-argument-install', 'owned-method-throw',
    'owned-ordinary-frame', 'owned-argument-read'].includes(s.kind))
  assert.deepEqual(phases.map(s => s.kind), ['owned-member-reference', 'owned-argument-install', 'owned-method-throw'])
  assert.notEqual(phases[0].target, phases[1].target)
  assert.equal(phases[0].receiver, phases[1].receiver)
  assert.deepEqual(phases[2].completion, {
    kind: 'throw', error: 'TypeError', reason: 'Cannot read properties of undefined', origin: 'argument-GetValue',
  })
  assert.deepEqual({ trace: actual.trace.map(([, v]) => v), error: phases[2].error }, native)
  assert.deepEqual(native, { trace: [7], error: 'TypeError' })
  assert.equal(actual.status, 'SourceThrow')
  assert.equal(actual.output, undefined)
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  try {
    globalThis.fetch = (url, init) => {
      assert.equal(String(url), 'https://fixture.invalid/owned-record')
      return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
    }
    assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
  } finally { globalThis.fetch = saved }
  const malformed = structuredClone(envelope)
  malformed.modules[0].steps.filter(s => s[0] === 'observe')[1][1][3][1][1][2][0] = '__proto__'
  assert.throws(() => createLinkedModuleStepper(malformed, port), /Invalid linked owned member call operand/)
})

test('bounded ordinary prototype lookup keeps inherited callable target distinct from actual receiver', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = source => lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: source }, entry, { ownedRecords: 'prototype' }))
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    for (const fixture of ['success', 'detached']) {
      const source = readFileSync(new URL('prototype/' + fixture + '.mjs', base), 'utf8')
      const envelope = compile(source), descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, 'portable-linked-module-owned-record/8')
      const stepper = createLinkedModuleStepper(envelope, port), records = []
      for (let step; (step = stepper.step());) records.push(step)
      const actual = stepper.result(), signals = records.flatMap(r => r.signals)
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/prototype.mjs', base)), fixture],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual(native, fixture === 'success' ? { trace: [11, 15, 9, { kind: 'undefined' }, 8, 3, 4, 15], latest: 10 } :
        { trace: [15], error: 'TypeError' })
      assert.deepEqual({ trace: actual.trace.map(([, value]) => value), ...(actual.output ? { latest: actual.output.value } :
        { error: signals.find(s => s.kind === 'owned-method-throw')?.error }) }, native)
      const refs = signals.filter(s => s.kind === 'owned-member-reference')
      const allocation = signals.filter(s => s.kind === 'owned-prototype-create')
      if (fixture === 'success') {
        assert.equal(refs.length, 6)
        assert.equal(new Set(refs.slice(0, 3).map(s => s.receiver)).size, 3)
        assert.equal(new Set(refs.slice(0, 3).map(s => s.target)).size, 1)
        assert.equal(refs[0].receiver, refs[3].receiver)
        assert.notEqual(refs[0].target, refs[3].target)
        assert.equal(refs[1].receiver, refs[4].receiver)
        assert.equal(refs[1].target, refs[4].target)
        assert.equal(allocation[1].prototype, allocation[0].object)
        assert.equal(allocation[0].prototype, allocation[2].prototype)
      } else {
        assert.equal(actual.status, 'SourceThrow')
        assert.equal(actual.output, undefined)
        assert.equal(signals.find(s => s.kind === 'owned-method-extract').target, refs[0].target)
      }
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
      const cyclic = structuredClone(envelope), step = cyclic.modules[0].steps.find(s => s[0] === 'owned-record-prototype')
      step[2] = step[1]
      assert.throws(() => createLinkedModuleStepper(cyclic, port), /Invalid linked owned prototype chain/)
      assert.throws(() => createLinkedModuleStepper({ ...envelope, format: 'portable-linked-module-owned-record/7' }),
        /Invalid linked owned prototype record declaration/)
    }
    assert.throws(() => compile('const plain={};const child={__proto__:plain};observe(child.missing(1));'), /Invalid owned member call operand/)
    assert.throws(() => compile('const a={};const b={__proto__:a};const c={__proto__:b};const d={__proto__:c};const e={__proto__:d};'), /Invalid owned prototype chain/)
    assert.throws(() => compile('function f(x){return x;} const child={__proto__:f}; observe(child.x);'), /Invalid owned prototype chain/)
    assert.throws(() => compile('const plain={};const child={["__proto__"]:plain}; observe(child.x);'), /Expected owned prototype initializer/)
  } finally { globalThis.fetch = saved }
})

test('OrdinaryGet runs a bounded inherited getter with the receiver and precise observable completion', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = source => lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: source }, entry, { ownedRecords: 'accessor' }))
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    for (const fixture of ['success', 'abrupt', 'no-setter']) {
      const source = readFileSync(new URL('accessor/' + fixture + '.mjs', base), 'utf8')
      const envelope = compile(source), descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, 'portable-linked-module-owned-record/9')
      const stepper = createLinkedModuleStepper(envelope, port), records = []
      for (let step; (step = stepper.step());) records.push(step)
      const actual = stepper.result(), signals = records.flatMap(r => r.signals)
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/accessor.mjs', base)), fixture],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual(native, fixture === 'success' ? { trace: [7, 8, 11, 12, { kind: 'undefined' }, 9, { kind: 'undefined' }, 5], latest: 6 } :
        fixture === 'abrupt' ? { trace: [7, 8], error: 42 } : { trace: [], error: 'TypeError' })
      const getterThrow = signals.find(s => s.kind === 'owned-getter-throw')
      assert.deepEqual({ trace: actual.trace.map(([, value]) => value), ...(actual.output ? { latest: actual.output.value } :
        { error: getterThrow?.completion.value ?? signals.find(s => s.kind === 'owned-getter-write-throw')?.error }) }, native)
      const enters = signals.filter(s => s.kind === 'owned-getter-enter')
      if (fixture === 'success') {
        assert.equal(new Set(enters.map(s => s.receiver)).size, 3)
        assert.equal(new Set(enters.map(s => s.holder)).size, 1)
        assert.equal(enters[2].receiver, enters[2].holder)
      } else if (fixture === 'abrupt') {
        assert.deepEqual(getterThrow.completion, { kind: 'throw', reason: 'number', value: 42 })
        assert.deepEqual(signals.filter(s => ['owned-member-reference', 'owned-argument-install', 'owned-getter-enter',
          'owned-getter-observe', 'owned-getter-throw', 'owned-ordinary-frame'].includes(s.kind)).map(s => s.kind),
        ['owned-member-reference', 'owned-argument-install', 'owned-getter-enter', 'owned-getter-observe', 'owned-getter-throw'])
        assert.equal(actual.output, undefined)
      } else {
        assert.equal(enters.length, 0)
        assert.equal(actual.status, 'SourceThrow')
      }
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
      const forged = structuredClone(envelope)
      forged.modules[0].steps.find(s => s[0] === 'owned-accessor-install')[3][1] = ['owned-read', 'raw']
      assert.throws(() => createLinkedModuleStepper(forged, port), /Invalid linked owned accessor installation/)
      assert.throws(() => createLinkedModuleStepper({ ...envelope, format: 'portable-linked-module-owned-record/8' }),
        /Write outside defining module/)
    }
    assert.throws(() => compile('const base={get x(){return 7;},get x(){return 9;}};'), /Invalid owned getter declaration/)
    assert.throws(() => compile('const base={set x(v){observe(v);}};'), /Expected owned prototype initializer/)
    assert.throws(() => compile('const base={get x(){return other.x;}};'), /Expected bounded expression tree/)
  } finally { globalThis.fetch = saved }
})

test('OrdinarySet dispatches inherited setters with evaluated RHS and preserves writes across abrupt completion', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = source => lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: source }, entry, { ownedRecords: 'setter' }))
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    for (const fixture of ['success', 'abrupt', 'no-setter']) {
      const path = fixture === 'no-setter' ? 'accessor/no-setter.mjs' : 'setter/' + fixture + '.mjs'
      const envelope = compile(readFileSync(new URL(path, base), 'utf8')), descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, 'portable-linked-module-owned-record/10')
      const stepper = createLinkedModuleStepper(envelope, port), records = []
      for (let step; (step = stepper.step());) records.push(step)
      const actual = stepper.result(), signals = records.flatMap(r => r.signals)
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/setter.mjs', base)), fixture],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual(native, fixture === 'success' ? { trace: [88, 7, 8, 5, 12, { kind: 'undefined' }, 13, 19, 12], latest: 5 } :
        fixture === 'abrupt' ? { trace: [7], error: 42 } : { trace: [], error: 'TypeError' })
      assert.deepEqual({ trace: actual.trace.map(([, v]) => v), ...(actual.output ? { latest: actual.output.value } : {
        error: signals.find(s => s.kind === 'owned-setter-throw')?.completion.value ??
          signals.find(s => s.kind === 'owned-getter-write-throw')?.error,
      }) }, native)
      const enters = signals.filter(s => s.kind === 'owned-setter-enter')
      const writes = signals.filter(s => s.kind === 'owned-setter-write')
      if (fixture === 'success') {
        assert.deepEqual(enters.map(s => s.argument.value), [7, 11, 13])
        assert.deepEqual(writes.map(s => s.value.value), [8, 12, 13])
        assert.equal(new Set(enters.map(s => s.holder)).size, 1)
        assert.equal(new Set(enters.map(s => s.receiver)).size, 2)
        assert.deepEqual(enters.map(s => s.receiver), writes.map(s => s.receiver))
        assert.equal(signals.filter(s => s.kind === 'owned-getter-enter' && s.key === 'fresh').length, 1)
      } else if (fixture === 'abrupt') {
        assert.deepEqual(signals.filter(s => s.kind.startsWith('owned-setter-') && s.kind !== 'owned-setter-install')
          .map(s => s.kind), ['owned-setter-enter', 'owned-setter-write', 'owned-setter-throw'])
        assert.equal(writes[0].value.value, 9)
        assert.equal(actual.output, undefined)
      } else {
        assert.equal(enters.length, 0)
        assert.equal(signals.filter(s => s.kind === 'owned-getter-enter').length, 0)
      }
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
      if (fixture !== 'no-setter') {
        const forged = structuredClone(envelope)
        forged.modules[0].steps.find(s => s[0] === 'owned-setter-install')[3][1][1][1] = '__proto__'
        assert.throws(() => createLinkedModuleStepper(forged, port), /Invalid linked owned accessor installation/)
      }
    }
    assert.throws(() => compile('const obj={set value(v){other.raw=v;}};'), /Expected bounded setter own receiver write/)
    assert.throws(() => compile('const obj={set value(v){this.raw=v;},set value(v){this.raw=v;}};'), /Invalid owned getter declaration/)
  } finally { globalThis.fetch = saved }
})

test('compound member Reference evaluates Get once, RHS once, and Set once on the original receiver', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = source => lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: source }, entry, { ownedRecords: 'compound' }))
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    for (const [fixture, witnessed] of [
      ['success', { trace: [7, 90, 8, 18, 11, 5, 11], latest: 13 }],
      ['get-throw', { trace: [1, 7], error: 41 }],
      ['rhs-throw', { trace: [1, 7, 90], error: 42 }],
      ['set-throw', { trace: [1, 7, 90], error: 43 }],
    ]) {
      const envelope = compile(readFileSync(new URL('compound/' + fixture + '.mjs', base), 'utf8'))
      const descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, 'portable-linked-module-owned-record/11')
      const stepper = createLinkedModuleStepper(envelope, port), records = []
      for (let step; (step = stepper.step());) records.push(step)
      const actual = stepper.result(), signals = records.flatMap(r => r.signals)
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/compound.mjs', base)), fixture],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual(native, witnessed)
      assert.deepEqual({ trace: actual.trace.map(([, v]) => v), ...(actual.output ? { latest: actual.output.value } : {
        error: signals.find(s => ['owned-getter-throw', 'owned-setter-throw'].includes(s.kind)).completion.value,
      }) }, native)
      const flow = signals.filter(s => ['owned-update-reference', 'owned-getter-enter', 'owned-update-add',
        'owned-setter-enter', 'owned-setter-write'].includes(s.kind))
      if (fixture === 'success') {
        assert.deepEqual(flow.map(s => s.kind), ['owned-update-reference', 'owned-getter-enter', 'owned-getter-enter',
          'owned-update-add', 'owned-setter-enter', 'owned-setter-write', 'owned-update-reference', 'owned-getter-enter',
          'owned-update-add', 'owned-setter-enter', 'owned-setter-write'])
        assert.deepEqual(flow.filter(s => s.kind === 'owned-update-add').map(({ left, right, result }) => [left, right, result]),
          [[7, 1, 8], [11, 2, 13]])
        assert.deepEqual([flow[0].receiver, flow[1].receiver, flow[4].receiver, flow[5].receiver],
          Array(4).fill(flow[0].receiver))
        assert.deepEqual([flow[6].receiver, flow[7].receiver, flow[9].receiver, flow[10].receiver],
          Array(4).fill(flow[6].receiver))
        assert.notEqual(flow[0].receiver, flow[6].receiver)
      } else {
        const expected = ['owned-update-reference', 'owned-getter-enter']
        if (fixture !== 'get-throw') expected.push('owned-getter-enter')
        if (fixture === 'set-throw') expected.push('owned-update-add', 'owned-setter-enter', 'owned-setter-write')
        assert.deepEqual(flow.map(s => s.kind), expected)
        assert.equal(actual.output, undefined)
        assert.equal(actual.status, 'SourceThrow')
        if (fixture === 'set-throw') assert.equal(flow.at(-1).value.value, 8)
      }
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
      assert.throws(() => createLinkedModuleStepper({ ...envelope, format: 'portable-linked-module-owned-record/10' }),
        /Invalid linked owned Set effect|Invalid linked|Invalid module operand/)
    }
    assert.throws(() => compile('const own={}; observe(own["__proto__"] += 1);'), /Expected literal owned setter target/)
    assert.throws(() => compile('const own={}; observe(own.x -= 1);'), /Expected bounded scalar or owned property projection/)
  } finally { globalThis.fetch = saved }
})

test('bounded base Construct initializes own instance data and reuses actual shared prototype method', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = sources => lowerLinkedModuleEnvelope(compileStaticGraph(sources, entry, { ownedRecords: 'class' }))
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    for (const [fixture, mode, expected] of [
      ['success', 'class', { trace: [10, 14, 19, 11], latest: 16 }],
      ['abrupt', 'class', { trace: [7], error: 42 }],
      ['typed', 'class-typed/emitted', { trace: [10, 14], latest: 16 }],
    ]) {
      const owners = fixture === 'typed' ? [entry, './state.mjs'] : [entry]
      const sources = Object.fromEntries(owners.map(id => [id, readFileSync(new URL(mode + '/' +
        (fixture === 'typed' ? id.slice(2) : fixture + '.mjs'), base), 'utf8')]))
      const envelope = compile(sources), descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, 'portable-linked-module-owned-record/12')
      const stepper = createLinkedModuleStepper(envelope, port), records = []
      assert.equal(stepper.snapshot().cells.find(c => c.id === (owners[1] ?? entry) +
        (fixture === 'abrupt' ? ':Boom' : ':Point')).contents.kind, 'uninitialized')
      for (let step; (step = stepper.step());) records.push(step)
      const actual = stepper.result(), signals = records.flatMap(r => r.signals)
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/class.mjs', base)), fixture],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual(native, expected)
      assert.deepEqual({ trace: actual.trace.map(([, v]) => v), ...(actual.output ? { latest: actual.output.value } :
        { error: signals.find(s => s.kind === 'owned-constructor-throw').completion.value }) }, native)
      const constructors = signals.filter(s => s.kind === 'owned-constructor-enter')
      const bindings = signals.filter(s => s.kind === 'owned-constructor-bind')
      if (fixture === 'abrupt') {
        assert.equal(bindings.length, 0)
        assert.equal(actual.output, undefined)
        assert.equal(stepper.snapshot().cells.find(c => c.id === entry + ':child').contents.kind, 'uninitialized')
        assert.deepEqual(signals.filter(s => s.kind.startsWith('owned-constructor-')).map(s => s.kind),
          ['owned-constructor-enter', 'owned-constructor-write', 'owned-constructor-throw'])
        assert.equal(signals.find(s => s.kind === 'owned-constructor-write').value.value, 9)
      } else {
        const refs = signals.filter(s => s.kind === 'owned-member-reference')
        assert.deepEqual(constructors.map(s => s.receiver), bindings.map(s => s.receiver))
        assert.notEqual(constructors[0].receiver, constructors[1].receiver)
        assert.equal(constructors[0].prototype, constructors[1].prototype)
        assert.equal(refs[0].target, refs[1].target)
        assert.deepEqual(refs.slice(0, 2).map(r => r.receiver), constructors.map(s => s.receiver))
      }
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
      const forged = structuredClone(envelope)
      const construct = forged.modules.find(m => m.url === (owners[1] ?? entry)).steps.find(s => s[0] === 'owned-class-construct')
      construct[2] = construct[1]
      assert.throws(() => createLinkedModuleStepper(forged, port), /Invalid linked owned Construct operand/)
    }
    assert.throws(() => compile({ [entry]: 'class Child extends Parent { constructor(a){this.raw=a;} add(a){return a;} }' }),
      /Only bounded base class/)
    assert.throws(() => compile({ [entry]: 'const l=new Point(2); class Point { constructor(x){this.raw=x;} m(a){return a;} }' }),
      /Expected prior local base class/)
    assert.throws(() => compile({ [entry]: 'class Point { constructor(x){this.raw=x;} m(a){return a;} } observe(Point(1));' }),
      /Invalid owned call operand/)
  } finally { globalThis.fetch = saved }
})

test('derived super shares base Construct using original newTarget, then binds private this once', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = sources => lowerLinkedModuleEnvelope(compileStaticGraph(sources, entry, { ownedRecords: 'derived-class' }))
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    for (const [fixture, expected] of [
      ['success', { trace: [9, 13, 3, 17, 13], latest: 26 }],
      ['before', { trace: [7], error: 'ReferenceError' }],
      ['base-throw', { trace: [7], error: 42 }],
      ['typed', { trace: [9, 13], latest: 26 }],
    ]) {
      const owners = fixture === 'typed' ? [entry, './state.mjs'] : [entry]
      const sources = Object.fromEntries(owners.map(id => [id, readFileSync(new URL(fixture === 'typed' ?
        'derived-typed/emitted/' + id.slice(2) : 'derived/' + fixture + '.mjs', base), 'utf8')]))
      const envelope = compile(sources), descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, 'portable-linked-module-owned-record/13')
      const stepper = createLinkedModuleStepper(envelope, port), records = []
      for (let step; (step = stepper.step());) records.push(step)
      const actual = stepper.result(), signals = records.flatMap(r => r.signals)
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/derived.mjs', base)), fixture],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual(native, expected)
      assert.deepEqual({ trace: actual.trace.map(([, v]) => v), ...(actual.output ? { latest: actual.output.value } : {
        error: signals.find(s => s.kind === 'owned-constructor-throw')?.completion.value ?? actual.status,
      }) }, native)
      const baseCalls = signals.filter(s => s.kind === 'owned-constructor-enter')
      const binds = signals.filter(s => s.kind === 'owned-derived-this-bind')
      const finalBinds = signals.filter(s => s.kind === 'owned-constructor-bind')
      if (fixture === 'before' || fixture === 'base-throw') {
        assert.equal(finalBinds.length, 0)
        assert.equal(binds.length, 0)
        assert.equal(stepper.snapshot().cells.find(c => c.id === entry + ':child').contents.kind, 'uninitialized')
        assert.equal(baseCalls.length, fixture === 'before' ? 0 : 1)
        const observations = signals.filter(s => s.kind === 'owned-constructor-write')
        assert.deepEqual(observations.map(s => [s.key, s.value.value]), fixture === 'before' ? [] : [['raw', 11]])
        if (fixture === 'base-throw') {
          assert.equal(baseCalls[0].newTarget, entry + ':Derived')
          assert.equal(baseCalls[0].class, entry + ':Base')
        }
      } else {
        const refs = signals.filter(s => s.kind === 'owned-member-reference')
        const defs = signals.filter(s => s.kind === 'owned-class-define')
        assert.equal(baseCalls.length, fixture === 'success' ? 3 : 2)
        assert.deepEqual(baseCalls.slice(0, 2).map(s => [s.class, s.newTarget, s.argument.value, s.prototype]),
          [9, 13].map(v => [(owners[1] ?? entry) + ':Base', (owners[1] ?? entry) + ':Derived', v, defs[1].prototype]))
        assert.deepEqual(binds.map(s => s.receiver), baseCalls.slice(0, 2).map(s => s.receiver))
        assert.deepEqual(finalBinds.slice(0, 2).map(s => s.receiver), binds.map(s => s.receiver))
        assert.equal(refs[0].target, refs[1].target)
        assert.notEqual(refs[0].receiver, refs[1].receiver)
        assert.deepEqual(refs.slice(0, 2).map(s => s.receiver), binds.map(s => s.receiver))
      }
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
      const forged = structuredClone(envelope), def = forged.modules.find(m => m.url === (owners[1] ?? entry)).steps.find(s => s[0] === 'owned-derived-class-def')
      def[3].push(def[3].find(s => s[0] === 'super'))
      assert.throws(() => createLinkedModuleStepper(forged, port), /Invalid linked owned derived class descriptor/)
    }
    assert.throws(() => compile({ [entry]: 'class A { constructor(x){this.raw=x;} m(a){return a;} } class B extends A { constructor(x){super(x);} m(a){return a;} } class C extends B { constructor(x){super(x);} m(a){return a;} }' }), /Expected earlier local base class/)
    assert.throws(() => compile({ [entry]: 'class A { constructor(x){this.raw=x;} m(a){return a;} } class B extends A { constructor(x){this.raw=x;} m(a){return a;} }' }), /Invalid bounded class descriptor/)
  } finally { globalThis.fetch = saved }
})

test('super method Reference starts at home prototype and keeps original receiver even across override', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = sources => lowerLinkedModuleEnvelope(compileStaticGraph(sources, entry, { ownedRecords: 'super-method' }))
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    for (const [fixture, expected] of [
      ['success', { trace: [18, 26, 4, 5], latest: 27 }],
      ['detached', { trace: [17], error: 'TypeError' }],
      ['typed', { trace: [18, 26], latest: 27 }],
    ]) {
      const owners = fixture === 'typed' ? [entry, './state.mjs'] : [entry]
      const sources = Object.fromEntries(owners.map(id => [id, readFileSync(new URL(fixture === 'typed' ?
        'super-typed/emitted/' + id.slice(2) : 'super-method/' + fixture + '.mjs', base), 'utf8')]))
      const envelope = compile(sources), descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, 'portable-linked-module-owned-record/14')
      const stepper = createLinkedModuleStepper(envelope, port), records = []
      for (let step; (step = stepper.step());) records.push(step)
      const actual = stepper.result(), signals = records.flatMap(r => r.signals)
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/super-method.mjs', base)), fixture],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual(native, expected)
      assert.deepEqual({ trace: actual.trace.map(([, v]) => v), ...(actual.output ? { latest: actual.output.value } : {
        error: signals.find(s => s.kind === 'owned-method-throw')?.error,
      }) }, native)
      const refs = signals.filter(s => s.kind === 'owned-member-reference')
      const supers = signals.filter(s => s.kind === 'owned-super-reference')
      const defs = signals.filter(s => s.kind === 'owned-class-define')
      assert.ok(supers.every(s => s.start === defs[0].prototype && s.home === defs[1].prototype))
      assert.equal(refs[0].receiver, supers[0].receiver)
      assert.notEqual(refs[0].target, supers[0].target)
      if (fixture === 'success') {
        assert.equal(refs[2].target, supers[0].target)
        assert.equal(refs[0].target, refs[1].target)
        assert.equal(supers[0].target, supers[1].target)
        assert.notEqual(supers[0].receiver, supers[1].receiver)
        const detached = supers.find(s => s.key === 'peek')
        assert.equal(detached.receiver, null)
      } else if (fixture === 'detached') {
        assert.equal(supers[1].target, supers[0].target)
        assert.equal(supers[1].receiver, null)
        assert.equal(actual.output, undefined)
      }
      const firstRef = signals.indexOf(supers[0])
      assert.equal(signals[firstRef - 1].event[0], 'enter')
      assert.equal(signals[firstRef + 1].event[0], 'enter')
      assert.match(signals[firstRef - 1].event[1], /:Derived#owned-class-prototype:value$/)
      assert.match(signals[firstRef + 1].event[1], /:Base#owned-class-prototype:value$/)
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
      const forged = structuredClone(envelope), def = forged.modules.find(m => m.url === (owners[1] ?? entry)).steps.find(s => s[0] === 'owned-derived-class-def')
      const body = def[4][0][1]
      body[1][1][1] = 'missing'
      assert.throws(() => createLinkedModuleStepper(forged, port), /Invalid linked owned derived class descriptor/)
    }
    assert.throws(() => compile({ [entry]: 'class Base{constructor(n){this.raw=n;} x(n){return n;}} class Child extends Base{constructor(n){super(n);} x(n){return super.missing(n);}}' }),
      /Invalid bounded super method target/)
    assert.throws(() => compile({ [entry]: 'class Base{constructor(n){this.raw=n;} x(n){return n;}} class Child extends Base{constructor(n){super(n);} x(n){return super.x(n,n);}}' }),
      /Invalid bounded super method target/)
  } finally { globalThis.fetch = saved }
})

test('class-private slot is branded by lexical class, not spelling, public fields or borrowed target', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = sources => lowerLinkedModuleEnvelope(compileStaticGraph(sources, entry, { ownedRecords: 'private-class' }))
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    for (const [fixture, expected] of [
      ['success', { trace: [10, 14, 10, 5], latest: 15 }],
      ['wrong-brand', { trace: [5, 5, 10, 10], error: 'TypeError' }],
      ['wrong-prototype', { trace: [5, 10], error: 'TypeError' }],
      ['typed', { trace: [10, 14], latest: 15 }],
    ]) {
      const owners = fixture === 'typed' ? [entry, './state.mjs'] : [entry]
      const sources = Object.fromEntries(owners.map(id => [id, readFileSync(new URL(fixture === 'typed' ?
        'private-typed/emitted/' + id.slice(2) : 'private/' + fixture + '.mjs', base), 'utf8')]))
      const envelope = compile(sources), descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, 'portable-linked-module-owned-record/15')
      const stepper = createLinkedModuleStepper(envelope, port), records = []
      for (let step; (step = stepper.step());) records.push(step)
      const actual = stepper.result(), signals = records.flatMap(r => r.signals)
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/private.mjs', base)), fixture],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual(native, expected)
      assert.deepEqual({ trace: actual.trace.map(([, v]) => v), ...(actual.output ? { latest: actual.output.value } : {
        error: signals.find(s => s.kind === 'owned-private-throw')?.error,
      }) }, native)
      const events = signals.filter(s => s.kind.startsWith('owned-private-'))
      const installed = events.filter(s => s.kind === 'owned-private-install')
      assert.equal(installed.length, fixture === 'success' ? 3 : fixture === 'wrong-prototype' ? 1 : 2)
      assert.equal(new Set(installed.map(s => s.receiver)).size, installed.length)
      assert.ok(events.every(s => !Object.hasOwn(s, 'value')))
      assert.doesNotMatch(JSON.stringify(stepper.snapshot()), /#slot/)
      const refs = signals.filter(s => s.kind === 'owned-member-reference')
      if (fixture === 'success') {
        assert.equal(refs[0].target, refs[1].target)
        assert.notEqual(refs[0].receiver, refs[1].receiver)
        assert.equal(installed[0].brand, installed[1].brand)
        assert.notEqual(installed[0].brand, installed[2].brand)
      } else if (fixture === 'wrong-brand') {
        assert.equal(refs[0].target, refs[2].target)
        assert.equal(refs[1].receiver, refs[2].receiver)
        assert.notEqual(installed[0].brand, installed[1].brand)
        assert.equal(events.find(s => s.kind === 'owned-private-reject').receiver, installed[1].receiver)
        assert.equal(events.find(s => s.kind === 'owned-private-reject').brand, installed[0].brand)
        assert.equal(actual.output, undefined)
      } else if (fixture === 'wrong-prototype') {
        assert.equal(refs[0].target, refs[1].target)
        assert.notEqual(refs[0].receiver, refs[1].receiver)
        assert.equal(events.find(s => s.kind === 'owned-private-reject').receiver, refs[1].receiver)
        assert.equal(events.find(s => s.kind === 'owned-private-reject').brand, installed[0].brand)
        assert.equal(actual.output, undefined)
      }
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
      const forged = structuredClone(envelope), def = forged.modules.find(m => m.url === (owners[1] ?? entry)).steps.find(s => s[0] === 'owned-private-class-def')
      def[4] = '#stolen'
      assert.throws(() => createLinkedModuleStepper(forged, port), /Invalid linked owned class descriptor/)
    }
    assert.throws(() => compile({ [entry]: 'class A{#slot;constructor(n){this.#slot=n;} read(a){return this.#other+a;}}' }),
      /Invalid owned private receiver access/)
    assert.throws(() => compile({ [entry]: 'class A{#slot;constructor(n){this.#slot=n;} read(a){return this.#slot+a;}} const a=new A(1); observe(a["#slot"]);' }),
      /Invalid owned nested key/)
  } finally { globalThis.fetch = saved }
})

test('derived Construct installs distinct lexical Base and Derived brands on one private receiver', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = sources => lowerLinkedModuleEnvelope(compileStaticGraph(sources, entry, { ownedRecords: 'derived-private' }))
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    for (const [fixture, expected] of [
      ['success', { trace: [10, 18, 35, 15, 23], latest: 28 }],
      ['wrong-brand', { trace: [10, 10, 10], error: 'TypeError' }],
      ['base-throw', { trace: [7], error: 42 }],
      ['typed', { trace: [10, 22], latest: 36 }],
    ]) {
      const owners = fixture === 'typed' ? [entry, './state.mjs'] : [entry]
      const sources = Object.fromEntries(owners.map(id => [id, readFileSync(new URL(fixture === 'typed' ?
        'derived-private-typed/emitted/' + id.slice(2) : 'derived-private/' + fixture + '.mjs', base), 'utf8')]))
      const envelope = compile(sources), descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, 'portable-linked-module-owned-record/16')
      const stepper = createLinkedModuleStepper(envelope, port), records = []
      for (let step; (step = stepper.step());) records.push(step)
      const actual = stepper.result(), signals = records.flatMap(r => r.signals)
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/derived-private.mjs', base)), fixture],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual(native, expected)
      assert.deepEqual({ trace: actual.trace.map(([, v]) => v), ...(actual.output ? { latest: actual.output.value } : {
        error: signals.find(s => s.kind === 'owned-constructor-throw')?.completion.value ??
          signals.find(s => s.kind === 'owned-private-throw')?.error,
      }) }, native)
      const module = owners[1] ?? entry
      const installs = signals.filter(s => s.kind === 'owned-private-install')
      const writes = signals.filter(s => s.kind === 'owned-private-write')
      assert.ok(signals.filter(s => s.kind.startsWith('owned-private-')).every(s => !Object.hasOwn(s, 'value')))
      assert.doesNotMatch(JSON.stringify(stepper.snapshot()), /#slot/)
      const phase = s => ['owned-constructor-enter', 'owned-private-install', 'owned-private-write', 'owned-derived-this-bind',
        'owned-constructor-bind', 'owned-constructor-throw'].includes(s.kind)
      if (fixture === 'base-throw') {
        assert.deepEqual(signals.filter(phase).map(s => s.kind),
          ['owned-constructor-enter', 'owned-private-install', 'owned-private-write', 'owned-constructor-throw'])
        assert.deepEqual([installs[0].brand, writes[0].brand], [module + ':Base', module + ':Base'])
        assert.equal(stepper.snapshot().cells.find(c => c.id === entry + ':child').contents.kind, 'uninitialized')
      } else {
        assert.deepEqual(signals.filter(phase).slice(0, 7).map(s => s.kind), [
          'owned-constructor-enter', 'owned-private-install', 'owned-private-write', 'owned-derived-this-bind',
          'owned-private-install', 'owned-private-write', 'owned-constructor-bind',
        ])
        assert.deepEqual(installs.slice(0, 2).map(s => s.brand), [module + ':Base', module + ':Derived'])
        assert.equal(installs[0].receiver, installs[1].receiver)
        if (fixture === 'wrong-brand') {
          const rejected = signals.find(s => s.kind === 'owned-private-reject')
          assert.equal(rejected.brand, module + ':Derived')
          assert.equal(rejected.receiver, installs[2].receiver)
        } else {
          const supers = signals.filter(s => s.kind === 'owned-super-reference')
          assert.ok(supers.length > 0)
          const firstRead = signals.find(s => s.kind === 'owned-private-read' && s.receiver === supers[0].receiver)
          assert.equal(firstRead.brand, module + (fixture === 'success' ? ':Base' : ':Derived'))
        }
      }
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
      const forged = structuredClone(envelope), def = forged.modules.find(m => m.url === module).steps.find(s => s[0] === 'owned-derived-private-class-def')
      def[5] = '#wrong'
      assert.throws(() => createLinkedModuleStepper(forged, port), /Invalid linked owned derived class descriptor/)
    }
  } finally { globalThis.fetch = saved }
})

test('portable property keys keep numeric/string alias and distinct same-description Symbols without exposing tokens', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const source = readFileSync(new URL('property-key/entry.mjs', base), 'utf8')
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = text => lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: text }, entry, { ownedRecords: 'property-key' }))
  const envelope = compile(source), descriptor = describeLinkedModuleCapability(envelope)
  assert.equal(descriptor.capability, 'portable-linked-module-owned-record/17')
  const stepper = createLinkedModuleStepper(envelope, port), records = []
  for (let step; (step = stepper.step());) records.push(step)
  const actual = stepper.result(), signals = records.flatMap(r => r.signals)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native/property-key.mjs', base))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(native, { trace: [2, 3, 5, 6, 8, 12], latest: 13 })
  assert.deepEqual({ trace: actual.trace.map(([, v]) => v), latest: actual.output.value }, native)
  const [a, b] = signals.filter(s => s.kind === 'owned-key-binding').map(s => s.key)
  assert.deepEqual([a, b], [{ kind: 'owned-symbol-key', id: 0 }, { kind: 'owned-symbol-key', id: 1 }])
  const refs = signals.filter(s => s.kind === 'owned-member-reference')
  const mutation = signals.find(s => s.kind === 'owned-key-binding-write')
  assert.deepEqual([refs[0].key, mutation.key, refs[1].key], [a, b, b])
  assert.equal(refs[0].receiver, refs[1].receiver)
  assert.notEqual(refs[0].target, refs[1].target)
  assert.ok(signals.indexOf(refs[0]) < signals.indexOf(mutation) && signals.indexOf(mutation) < signals.indexOf(refs[1]))
  const data = stepper.snapshot().cells.find(c => c.id === entry + ':data').contents.fields
  assert.deepEqual(data.map(([key, value]) => [key, value.value]), [[a, 2], [b, 3], ['1', 6]])
  assert.doesNotMatch(JSON.stringify(stepper.snapshot()), /description|same/)
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  try {
    globalThis.fetch = (url, init) => {
      assert.equal(String(url), 'https://fixture.invalid/owned-record')
      return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
    }
    assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
  } finally { globalThis.fetch = saved }
  assert.throws(() => compile(source + '\nobserve(first);'), /Invalid module operand/)
  assert.throws(() => compile(source.replace('const first', 'export const first')), /Invalid bounded Symbol declaration/)
  assert.throws(() => compile(source + '\nconst Symbol = 7;'), /Invalid or duplicate binding/)
  const forged = structuredClone(envelope)
  forged.modules[0].steps.find(s => s[0] === 'observe' && s[1][0] === 'owned-member-call')[1][2][1] = entry + ':data'
  assert.throws(() => createLinkedModuleStepper(forged, port), /Invalid linked owned member call operand/)
})

test('ordinary own data keys sort canonical indices then preserve string and Symbol creation order', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const source = readFileSync(new URL('own-keys/entry.mjs', base), 'utf8')
  const port = { exportRead: { module: entry, export: 'latest', type: 'boolean', cell: entry + ':latest' } }
  const compile = text => lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: text }, entry, { ownedRecords: 'own-keys' }))
  const envelope = compile(source), descriptor = describeLinkedModuleCapability(envelope)
  assert.equal(descriptor.capability, 'portable-linked-module-owned-record/18')
  const stepper = createLinkedModuleStepper(envelope, port), records = []
  for (let step; (step = stepper.step());) records.push(step)
  const actual = stepper.result(), signals = records.flatMap(r => r.signals)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native/own-keys.mjs', base))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: actual.trace.map(([, value]) => value), latest: actual.output.value }, native)
  assert.equal(native.trace[0], 99)
  assert.deepEqual(native.trace.slice(1), [true, true, true, true, true, true, true, true, true, false, true, true, true])
  assert.equal(native.latest, true)
  const queries = signals.filter(s => s.kind === 'owned-key-query')
  assert.ok(queries.every(s => typeof s.matches === 'boolean' && !Object.hasOwn(s, 'key')))
  assert.deepEqual(signals.filter(s => s.kind === 'owned-data-delete').map(s => s.present), [true, true])
  const heap = stepper.snapshot().cells.find(c => c.id === entry + ':data').contents.fields
  assert.equal(heap.filter(([k]) => k === '2').length, 1)
  assert.ok(heap.some(([k]) => k === '4294967295'))
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  try {
    globalThis.fetch = (url, init) => {
      assert.equal(String(url), 'https://fixture.invalid/owned-record')
      return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
    }
    assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
  } finally { globalThis.fetch = saved }
  const forged = structuredClone(envelope)
  forged.modules[0].steps.find(s => s[0] === 'observe' && s[1][0] === 'owned-key-at-is')[1][2] = 29
  assert.throws(() => createLinkedModuleStepper(forged, port), /Invalid linked owned scalar key query/)
  assert.throws(() => compile('const o={}; observe(Reflect.ownKeys(o));'), /Invalid owned identifier|Expected bounded/)
  assert.throws(() => compile('const o={}; const Reflect=7; observe(Reflect.ownKeys(o)[0] === "x");'), /Invalid or duplicate binding/)
})

test('bounded DefineOwnProperty preserves exact data flags and strict write/delete refusals', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = text => lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: text }, entry, { ownedRecords: 'descriptor' }))
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    for (const [fixture, reason] of [
      ['success', null], ['redefine', 'Owned data descriptor redefinition rejected'],
      ['write', 'Owned data property is not writable'], ['delete', 'Owned data property is not configurable'],
      ['enumerable', 'Owned data descriptor redefinition rejected'],
    ]) {
      const source = readFileSync(new URL('descriptor/' + fixture + '.mjs', base), 'utf8')
      const envelope = compile(source), descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, 'portable-linked-module-owned-record/19')
      const stepper = createLinkedModuleStepper(envelope, port), records = []
      for (let step; (step = stepper.step());) records.push(step)
      const actual = stepper.result(), signals = records.flatMap(r => r.signals)
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/descriptor.mjs', base)), fixture],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual(native, reason ? { trace: [7], error: 'TypeError' } : {
        trace: [false, false, false, true, 2, true, false, 8, true, { kind: 'undefined' }, 10, 7], latest: 3,
      })
      const failure = signals.find(s => s.kind === 'owned-data-descriptor-error')
      assert.deepEqual({ trace: actual.trace.map(([, v]) => v), ...(actual.output ? { latest: actual.output.value } : { error: failure?.error }) }, native)
      if (reason) {
        assert.equal(failure.reason, reason)
        assert.equal(actual.status, 'SourceThrow')
        assert.equal(actual.output, undefined)
        assert.deepEqual(stepper.snapshot().cells.find(c => c.id === entry + ':o').contents.fields,
          [['locked', { kind: 'number', value: 7, attributes: { writable: false, enumerable: false, configurable: false } }]])
      }
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
      const forged = structuredClone(envelope)
      forged.modules[0].steps.find(s => s[0] === 'owned-define-data')[3].push(['get', ['number', 1]])
      assert.throws(() => createLinkedModuleStepper(forged, port), /Invalid linked owned data descriptor definition/)
    }
    assert.throws(() => compile('const o={};Object.defineProperty(o,"x",{get:7});'), /Unsupported owned descriptor attribute/)
    assert.throws(() => compile('const o={};Object.defineProperty(o,"x",{value:7,writable:1});'), /Expected Boolean descriptor attribute/)
    assert.throws(() => compile('const o={};const Object=7;Object.defineProperty(o,"x",{value:7});'), /Invalid or duplicate binding/)
  } finally { globalThis.fetch = saved }
})

test('ordinary [[Extensible]], seal and freeze share bounded data descriptor transitions', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = source => lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: source }, entry, { ownedRecords: 'integrity' }))
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    for (const [fixture, error] of [
      ['success', null], ['new-own', 'Owned object is not extensible'], ['inherited-set', 'Owned object is not extensible'],
      ['define-new', 'Owned object is not extensible'], ['freeze-write', 'Owned data property is not writable'],
      ['freeze-redefine', 'Owned data descriptor redefinition rejected'], ['seal-delete', 'Owned data property is not configurable'],
      ['readd', 'Owned object is not extensible'],
    ]) {
      const source = readFileSync(new URL('integrity/' + fixture + '.mjs', base), 'utf8')
      const envelope = compile(source), descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, 'portable-linked-module-owned-record/20')
      const stepper = createLinkedModuleStepper(envelope, port), records = []
      for (let step; (step = stepper.step());) records.push(step)
      const actual = stepper.result(), signals = records.flatMap(r => r.signals)
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/integrity.mjs', base)), fixture],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual(native, error ? { trace: [4], error: 'TypeError' } : {
        trace: [true, false, true, false, false, false, true, 9, true, false, true, false, 7], latest: 4,
      })
      const refusal = signals.find(s => s.kind === 'owned-data-descriptor-error')
      assert.deepEqual({ trace: actual.trace.map(([, v]) => v), ...(actual.output ? { latest: actual.output.value } :
        { error: refusal?.error }) }, native)
      const cells = stepper.snapshot().cells
      const own = cells.find(c => c.id === entry + ':o').contents
      const parent = cells.find(c => c.id === entry + ':parent').contents
      assert.equal(own.extensible, false)
      assert.deepEqual(own.fields.map(([k, v]) => [k, v.value]), fixture === 'readd' ? [] : [['own', 4]])
      assert.equal(parent.extensible, true)
      assert.deepEqual(parent.fields, [['inherited', { kind: 'number', value: error ? 6 : 9 }]])
      if (error) {
        assert.equal(refusal.reason, error)
        assert.equal(actual.output, undefined)
      } else {
        assert.deepEqual(signals.filter(s => s.kind === 'owned-integrity').map(s => [s.operation, s.updated]),
          [['preventExtensions', 0], ['freeze', 1], ['seal', 1]])
        assert.deepEqual(own.fields[0][1].attributes, { writable: false, configurable: false, enumerable: true })
      }
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
      const forged = structuredClone(envelope)
      forged.modules[0].steps.find(s => s[0] === 'owned-integrity')[2] = 'unfreeze'
      assert.throws(() => createLinkedModuleStepper(forged, port), /Invalid linked owned integrity operation/)
    }
    assert.throws(() => compile('const o={};const Object=1;Object.freeze(o);'), /Invalid or duplicate binding/)
    assert.throws(() => compile('const o={};Object.preventExtensions(o,1);'), /Expected bounded integrity operation arity/)
  } finally { globalThis.fetch = saved }
})

test('owned arrays reuse bounded data descriptors and commit partial ArraySetLength failure', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = source => lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: source }, entry, { ownedRecords: 'array-exotic' }))
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    const u = { kind: 'undefined' }
    for (const [fixture, expected] of [
      ['reflect', { trace: [false, 2, 11, u, u, true, false, false, true, false, 44], latest: 2 }],
      ['strict', { trace: [4], error: 'TypeError' }],
      ['growth', { trace: [u, 5, u, u, true, 5, true], latest: 19 }],
    ]) {
      const source = readFileSync(new URL('array-exotic/' + fixture + '.mjs', base), 'utf8')
      const envelope = compile(source), descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, 'portable-linked-module-owned-record/21')
      const stepper = createLinkedModuleStepper(envelope, port), records = []
      for (let step; (step = stepper.step());) records.push(step)
      const actual = stepper.result(), signals = records.flatMap(r => r.signals)
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/array-exotic.mjs', base)), fixture],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual(native, expected)
      assert.deepEqual({ trace: actual.trace.map(([, value]) => value), ...(actual.output ? { latest: actual.output.value } :
        { error: signals.find(s => s.kind === 'owned-data-descriptor-error')?.error }) }, native)
      const array = stepper.snapshot().cells.find(c => c.id === entry + ':a').contents
      assert.equal(array.kind, 'owned-array')
      const length = array.fields.find(([k]) => k === 'length')[1]
      assert.deepEqual(length.attributes, { writable: fixture === 'growth', configurable: false, enumerable: false })
      if (fixture !== 'growth') {
        assert.deepEqual(array.fields.map(([k, f]) => [k, f.value]),
          [['length', 2], ['0', fixture === 'reflect' ? 44 : 10], ['1', 11]])
        assert.equal(array.fields[2][1].attributes.configurable, false)
      }
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
      const corrupt = structuredClone(envelope)
      corrupt.modules[0].steps.find(s => s[0] === 'owned-array-def')[2][0] = ['object', 7]
      assert.throws(() => createLinkedModuleStepper(corrupt, port), /Invalid linked owned array declaration/)
    }
    assert.throws(() => compile('const a=[{}];'), /Expected bounded array element/)
    assert.throws(() => compile('const a=[1];const b=[...a];'), /Expected bounded array element/)
  } finally { globalThis.fetch = saved }
})

test('one owned Array cursor serves dense literal spread and ordered lexical call expansion', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = source => lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: source }, entry, { ownedRecords: 'array-spread' }))
  const source = readFileSync(new URL('array-spread/entry.mjs', base), 'utf8')
  const envelope = compile(source), descriptor = describeLinkedModuleCapability(envelope)
  assert.equal(descriptor.capability, 'portable-linked-module-owned-record/22')
  const stepper = createLinkedModuleStepper(envelope, port), records = []
  for (let step; (step = stepper.step());) records.push(step)
  const actual = stepper.result(), u = { kind: 'undefined' }
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native/array-spread.mjs', base))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(native, { trace: [u,true,true,23,u,15], latest: 22 })
  assert.deepEqual({ trace: actual.trace.map(([,value]) => value), latest: actual.output.value }, native)
  assert.deepEqual(records.flatMap(r => r.signals).filter(s => s.kind === 'owned-array-spread').map(s =>
    s.values.map(v => v.kind === 'undefined' ? u : v.value)), [[u,5],[9,5],[9],[9]])
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
  assert.throws(() => compile('const b=[...a];const a=[1];'), /Invalid ready owned array operand/)
  assert.throws(() => compile('const a={};const b=[...a];'), /Invalid ready owned array operand/)
  const wrong = structuredClone(envelope)
  wrong.format = 'portable-linked-module-owned-record/21'
  assert.throws(() => createLinkedModuleStepper(wrong, port), /Invalid linked owned array declaration/)
  const wrongSource = structuredClone(envelope)
  wrongSource.modules[0].steps.find(s => s[0] === 'owned-array-def' && s[2][0][0] === 'owned-array-spread')[2][0][1] = entry + ':pair'
  assert.throws(() => createLinkedModuleStepper(wrongSource, port), /Invalid linked ready owned array operand/)

  const abortEnvelope = compile(readFileSync(new URL('array-spread/abrupt.mjs', base), 'utf8'))
  const abortStepper = createLinkedModuleStepper(abortEnvelope, port), abortRecords = []
  for (let step; (step = abortStepper.step());) abortRecords.push(step)
  const abortSignals = abortRecords.flatMap(r => r.signals)
  const nativeAbort = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native/array-spread.mjs', base)), 'abrupt'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(nativeAbort, { trace: [7,8], reason: 42 })
  assert.deepEqual(abortStepper.result().trace.map(([,value]) => value), nativeAbort.trace)
  assert.deepEqual(abortSignals.filter(s => s.kind.startsWith('owned-getter') || s.kind === 'owned-array-spread').map(s => s.kind),
    ['owned-getter-install','owned-array-spread','owned-getter-enter','owned-getter-observe','owned-getter-throw'])
  assert.equal(abortSignals.find(s => s.kind === 'owned-getter-observe').value.value, nativeAbort.trace[1])
  assert.equal(abortSignals.find(s => s.kind === 'owned-getter-throw').completion.value, nativeAbort.reason)
  assert(!abortSignals.some(s => s.kind === 'owned-ordinary-frame'))
  assert(!abortStepper.result().output)
  assert.deepEqual(replayLinkedModulePrefix(abortEnvelope, { format: linkedReplayWitnessFormat, envelope: abortEnvelope,
    prefix: JSON.parse(JSON.stringify(abortRecords)) }, port).result, abortStepper.result())

  class Endpoint extends RpcTarget { run(request, options) { return runLinkedModuleDispatch(request, options) } }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
    assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({
      descriptor: describeLinkedModuleCapability(abortEnvelope), envelope: abortEnvelope,
    }, port), abortStepper.result())
  } finally { globalThis.fetch = saved }
})

test('spread keeps raw argument count and presence while the shared frame initializes two defaults', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const source = readFileSync(new URL('array-spread-defaults/entry.mjs', base), 'utf8')
  const envelope = lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: source }, entry, { ownedRecords: 'array-spread-defaults' }))
  const descriptor = describeLinkedModuleCapability(envelope)
  assert.equal(descriptor.capability, 'portable-linked-module-owned-record/23')
  const stepper = createLinkedModuleStepper(envelope, port), records = []
  for (let step; (step = stepper.step());) records.push(step)
  const actual = stepper.result(), signals = records.flatMap(r => r.signals)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native/array-spread-defaults.mjs', base))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(native, { trace: [18,18,16,15,2,0,10], latest: 16 })
  assert.deepEqual({ trace: actual.trace.map(([,n]) => n), latest: actual.output.value }, native)
  const u = { kind: 'undefined' }
  const frames = signals.filter(s => s.kind === 'owned-ordinary-frame').map(s => s.event)
  assert.deepEqual(frames.filter(([op]) => op === 'enter').map(([, , raw]) => raw), [[u,8],[u,8],[4],[],[0,0],[4,0],[4]])
  assert.deepEqual(frames.filter(([op]) => op === 'default-parameter').map(([, , ...event]) => event),
    [[0,4],[0,4],[1,7],[0,4],[1,7],[1,7]])
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
  const wrong = structuredClone(envelope)
  wrong.format = 'portable-linked-module-owned-record/22'
  assert.throws(() => createLinkedModuleStepper(wrong, port), /Invalid linked owned record declaration/)
  class Endpoint extends RpcTarget { run(request, options) { return runLinkedModuleDispatch(request, options) } }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
  } finally { globalThis.fetch = saved }
})

test('unchanged checked TypeScript tuple-spread emit reaches the same raw default frame', () => {
  const entry = './entry.mjs', root = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url)
  const sources = Object.fromEntries([entry,'./state.mjs'].map(id =>
    [id,readFileSync(new URL('array-spread-defaults/emitted/' + id.slice(2), root), 'utf8')]))
  const envelope = lowerLinkedModuleEnvelope(compileStaticGraph(sources, entry, { ownedRecords: 'array-spread-defaults' }))
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native/array-spread-defaults.mjs',root)), 'typed'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(native, {explicitResult:18,sparseResult:18,missingResult:15,latest:2})
  for (const [name,expected] of Object.entries(native)) {
    const stepper = createLinkedModuleStepper(envelope, {exportRead:{module:entry,export:name,type:'number',cell:entry+':'+name}})
    while(stepper.step()) {}
    assert.equal(stepper.result().output.value, expected)
  }
})

test('array patterns share the owned cursor, lazy defaults, scalar init and dense rest allocation', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = source => lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: source }, entry, { ownedRecords: 'array-binding' }))
  const envelope = compile(readFileSync(new URL('array-binding/entry.mjs', base), 'utf8'))
  const descriptor = describeLinkedModuleCapability(envelope), stepper = createLinkedModuleStepper(envelope, port), records = []
  assert.equal(descriptor.capability, 'portable-linked-module-owned-record/24')
  for (let step; (step = stepper.step());) records.push(step)
  const actual = stepper.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native/array-binding.mjs', base))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(native, {trace: [7,0,9,{kind:'undefined'},12,true,true,6,0,6,0,1],latest:6})
  assert.deepEqual({trace:actual.trace.map(([,v])=>v),latest:actual.output.value}, native)
  const signals = records.flatMap(r=>r.signals)
  assert.deepEqual(signals.filter(s=>s.kind==='owned-array-binding-default').map(s=>[s.cell,s.exhausted,s.value.value]),
    [[entry+':first',false,7],[entry+':next',false,9],[entry+':absent',true,6]])
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
  const wrong = structuredClone(envelope)
  wrong.format = 'portable-linked-module-owned-record/23'
  assert.throws(() => createLinkedModuleStepper(wrong, port), /Invalid linked owned array binding declaration/)
  assert.throws(() => compile('const a=[1];const [x=y+1,y]=a;'), /Invalid bounded array binding pattern/)
  assert.throws(() => compile('const a={};const [x]=a;'), /Invalid owned array binding operands/)
  const forged = structuredClone(envelope)
  // The initializer may read a prior binding in this pattern, not a
  // visible cell elsewhere in the same module.
  forged.modules[0].steps.find(s=>s[0]==='owned-array-bind')[2][3][2][1] = entry+':absent'
  assert.throws(() => createLinkedModuleStepper(forged, port), /Invalid linked owned array binding declaration/)
  class Endpoint extends RpcTarget { run(request, options) { return runLinkedModuleDispatch(request, options) } }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
  } finally { globalThis.fetch = saved }
})

test('owned for-of drives the live Array cursor through guarded Set and ordinary break/continue completions', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = source => lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: source }, entry, { ownedRecords: 'array-for-of' }))
  const envelope = compile(readFileSync(new URL('array-for-of/entry.mjs', base), 'utf8'))
  const descriptor = describeLinkedModuleCapability(envelope), stepper = createLinkedModuleStepper(envelope, port), records = []
  assert.equal(descriptor.capability, 'portable-linked-module-owned-record/25')
  for (let step; (step = stepper.step());) records.push(step)
  const actual = stepper.result(), u = {kind:'undefined'}
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native/array-for-of.mjs', base))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(native, { trace:[8,3,3,0,u,4,6,u,10], latest:8 })
  assert.deepEqual({trace:actual.trace.map(([,v])=>v),latest:actual.output.value}, native)
  const signals = records.flatMap(r=>r.signals)
  assert.deepEqual(signals.filter(s=>s.kind==='owned-for-of-next').map(s=>[s.cell,s.index,s.value.kind==='undefined'?u:s.value.value]),
    [[entry+':alias',0,1],[entry+':alias',1,8],[entry+':alias',2,3],
     [entry+':sparse',0,0],[entry+':sparse',1,u],[entry+':sparse',2,5],
     [entry+':growing',0,6],[entry+':growing',1,u],[entry+':growing',2,10]])
  assert.deepEqual(signals.filter(s=>s.kind==='owned-for-of-complete').map(s=>s.result), ['exhausted','break','exhausted','exhausted'])
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
  const wrong = structuredClone(envelope)
  wrong.format = 'portable-linked-module-owned-record/24'
  assert.throws(() => createLinkedModuleStepper(wrong, port), /Unsupported|Invalid/)
  assert.throws(() => compile('const a={};for (const x of a) observe(x);'), /Invalid owned for-of operands/)
  assert.throws(() => compile('const a=[1];for (const x of a) observe(x.y);'), /Expected owned for-of scalar expression/)
  assert.throws(() => compile('const a=[1];for (const a of a) observe(a);'), /Owned for-of head does not admit lexical TDZ shadowing/)
  const forged = structuredClone(envelope)
  forged.modules[0].steps.find(s=>s[0]==='owned-for-of')[2][0][3][0][1] = entry+':latest'
  assert.throws(() => createLinkedModuleStepper(forged, port), /Invalid linked owned for-of operands/)
  class Endpoint extends RpcTarget { run(request, options) { return runLinkedModuleDispatch(request, options) } }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
  } finally { globalThis.fetch = saved }
})

test('bounded owned IteratorRecord shares for-of and preserves IteratorClose completion precedence', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = source => lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: source }, entry, { ownedRecords: 'owned-iterator' }))
  class Endpoint extends RpcTarget { run(request, options) { return runLinkedModuleDispatch(request, options) } }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    for (const [id,path,expected,methods] of [
      ['normal','normal',{trace:[0,1,20,0,1,2,2],latest:13}, ['open','next','return','open','next','next','next']],
      ['pending','pending-throw',{trace:[0,1,20],reason:42}, ['open','next','return']],
      ['break','break-throw',{trace:[0,1,20],reason:77}, ['open','next','return']],
      ['set','set-throw',{trace:[0,1,20],reason:'TypeError'}, ['open','next','return']],
      ['next','next-throw',{trace:[0,1,1],reason:31}, ['open','next','next']],
    ]) {
      const source = readFileSync(new URL('iterator-close/'+path+'.mjs', base), 'utf8')
      const envelope = compile(source), descriptor = describeLinkedModuleCapability(envelope), records = []
      assert.equal(descriptor.capability, 'portable-linked-module-owned-record/26')
      const stepper = createLinkedModuleStepper(envelope, port)
      for (let step; (step = stepper.step());) records.push(step)
      const actual = stepper.result(), signals = records.flatMap(r=>r.signals)
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/iterator-close.mjs', base)), id],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual(native, expected)
      assert.deepEqual(signals.filter(s=>s.kind==='owned-iterator-call').map(s=>s.method), methods)
      const completion = signals.find(s=>s.kind==='uncaught-synchronous-throw')?.completion
      if (id==='pending') assert.equal(completion.origin.kind,'owned-for-of')
      if (id==='set') assert.equal(completion.origin.kind,'owned-array-set')
      if (id==='break' || id==='next') assert.equal(completion.origin.phase,id==='break'?'return':'next')
      assert.deepEqual({trace:actual.trace.map(([,v])=>v),...(completion?{reason:completion.value ?? completion.reason}:{latest:actual.output.value})}, native)
      assert.equal(Boolean(actual.output),!completion)
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
      const forged = structuredClone(envelope)
      forged.modules[0].steps.find(s=>s[0]==='owned-iterator-def')[2][1].push(['set-counter',['number',2]])
      assert.throws(() => createLinkedModuleStepper(forged, port), /Invalid linked owned IteratorRecord declaration/)
      if (id==='normal') {
        assert.throws(()=>compile(source.replace('const iterable','export const iterable')), /factory must remain private const/)
        assert.throws(()=>compile(source+'\nobserve(iterable.next);'), /Invalid owned scalar projection/)
        const wrong=structuredClone(envelope)
        wrong.format='portable-linked-module-owned-record/25'
        assert.throws(()=>createLinkedModuleStepper(wrong,port), /Invalid linked owned IteratorRecord declaration/)
      }
    }
  } finally { globalThis.fetch = saved }
})

test('for-of reuses the pinned Values generator frame for break, exhaustion and pending body throw', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = source => lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: source }, entry, { ownedRecords: 'owned-generator-iterator' }))
  class Endpoint extends RpcTarget { run(request, options) { return runLinkedModuleDispatch(request, options) } }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    for (const [fixture, expected, events] of [
      ['normal',{trace:[11,10,21,22,20],latest:7},[
        ['open','start',0],['next','yield',0],['return','done',0],
        ['open','start',0],['next','yield',0],['next','yield',1],['next','done',2],
      ]],
      ['throw',{trace:[31,32,30],reason:42},[
        ['open','start',0],['next','yield',0],['next','yield',1],['return','done',1],
      ]],
    ]) {
      const source = readFileSync(new URL('generator-iterator/'+fixture+'.mjs', base), 'utf8')
      const envelope = compile(source), descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, 'portable-linked-module-owned-record/27')
      const valuesPlan = lowerGenerator('export function* run(cell){try{yield cell+1;yield cell+2;return cell+99;}finally{observe(cell);}}')
      assert.deepEqual(envelope.modules[0].steps.find(s=>s[0]==='owned-generator-def')[2], valuesPlan)

      const work = createLinkedModuleStepper(envelope, port), records = []
      for (let step; (step = work.step());) records.push(step)
      const actual = work.result(), signals = records.flatMap(r=>r.signals)
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/generator-iterator.mjs', base)), fixture],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual(native, expected)
      const completion = signals.find(s=>s.kind==='uncaught-synchronous-throw')?.completion
      assert.deepEqual({trace:actual.trace.map(([,v])=>v),...(completion?{reason:completion.value}:{latest:actual.output.value})}, native)
      assert.deepEqual(signals.filter(s=>s.kind==='owned-generator-control').map(s=>[s.method,s.status,s.pc]),events)
      if (completion) assert.equal(completion.origin.kind,'owned-for-of')
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({ descriptor, envelope }, port), actual)
      const forged = structuredClone(envelope)
      forged.modules[0].steps.find(s=>s[0]==='owned-generator-def')[2].code[0][2] = true
      assert.throws(() => createLinkedModuleStepper(forged, port), /Invalid linked owned generator declaration/)
      if (fixture==='normal') {
        assert.throws(()=>compile(source.replace('yield cell + 1;','cell = yield cell + 1;')), /Unsupported owned generator source/)
        assert.throws(()=>compile(source.replace('observe(cell);','yield cell; observe(cell);')), /Unsupported owned generator source/)
        const wrong=structuredClone(envelope)
        wrong.format='portable-linked-module-owned-record/26'
        assert.throws(()=>createLinkedModuleStepper(wrong,port), /Invalid linked owned generator declaration/)
      }
    }
  } finally { globalThis.fetch = saved }
})

test('linked direct generator requests store real undefined, null and zero and preserve closed-state behavior', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = source => lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: source }, entry, { ownedRecords: 'owned-generator-direct' }))
  const source = readFileSync(new URL('generator-direct/entry.mjs',base),'utf8')
  const envelope = compile(source), descriptor = describeLinkedModuleCapability(envelope)
  assert.equal(descriptor.capability, 'portable-linked-module-owned-record/28')
  const work = createLinkedModuleStepper(envelope,port), records=[]
  for(let step;(step=work.step());)records.push(step)
  const actual=work.result(), signals=records.flatMap(r=>r.signals), u={kind:'undefined'}
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native/generator-direct.mjs',base))], { timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH} }))
  assert.deepEqual(native,{trace:[5,false,u,false,u,null,true,u,true,7,9,null,false,0,true,8],latest:0})
  assert.deepEqual({trace:actual.trace.map(([,v])=>v),latest:actual.output.value},native)
  assert.deepEqual(signals.filter(s=>s.kind==='owned-generator-control' && s.cell===entry+':a').map(s=>[s.method,s.status,s.pc]),
    [['open','start',0],['next','yield',0],['next','yield',1],['return','done',1],['next','done',1],['return','done',1]])
  assert.deepEqual(signals.filter(s=>s.kind==='owned-generator-result').map(s=>[s.instance,s.done,s.value.kind,s.value.value]),
    [[entry+':a',false,'number',5],[entry+':a',false,'undefined',undefined],[entry+':a',true,'null',null],
     [entry+':a',true,'undefined',undefined],[entry+':a',true,'number',7],
     [entry+':b',false,'number',9],[entry+':b',false,'null',null],[entry+':b',true,'number',0],[entry+':c',true,'number',8]])
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, port).result, actual)
  assert.throws(()=>compile(source.replace('cell = yield cell;','cell = yield cell+1;')), /Unsupported owned generator source/)
  const fake=structuredClone(envelope)
  fake.modules[0].steps.find(s=>s[0]==='owned-generator-request')[4]={kind:'undefined',replacement:0}
  assert.throws(()=>createLinkedModuleStepper(fake,port),/Invalid linked owned generator request/)
  const wrong=structuredClone(envelope)
  wrong.format='portable-linked-module-owned-record/27'
  assert.throws(()=>createLinkedModuleStepper(wrong,port),/Invalid linked owned generator declaration/)
  assert.throws(()=>compile(source.replace('const first =','export const first =')), /Expected private owned generator request result/)
  class Endpoint extends RpcTarget { run(request, options) { return runLinkedModuleDispatch(request, options) } }
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try {
    assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({descriptor,envelope},port),actual)
  } finally { globalThis.fetch=saved }
})

test('linked intrinsic async generator closes across actual FIFO yield, consumer and return reactions', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const compile = source => lowerLinkedModuleEnvelope(compileStaticGraph({ [entry]: source }, entry, { ownedRecords: 'owned-async-generator' }))
  class Endpoint extends RpcTarget { run(request, options) { return runLinkedModuleDispatch(request, options) } }
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try {
    for (const fixture of ['break','throw']) {
      const source=readFileSync(new URL('async-generator/'+fixture+'.mjs',base),'utf8')
      const envelope=compile(source), descriptor=describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability,'portable-linked-module-owned-record/29')
      const work=createLinkedModuleStepper(envelope,port), records=[]
      for(let step;(step=work.step());)records.push(step)
      const actual=work.result(), signals=records.flatMap(r=>r.signals)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        fileURLToPath(new URL('native/async-generator.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native,fixture==='break'?
        {trace:[1,10,11,12,4,13,4,14,50,15],latest:7}:
        {trace:[1,10,11,12,4,13,4,14,15],reason:42})
      assert.throws(()=>createLinkedModuleStepper(envelope,{...port,fixtureReply:{module:entry,fulfilled:true}}),
        /Invalid export read descriptor/)
      const completion=signals.find(s=>s.kind==='owned-async-generator-body-throw')?.completion
      assert.deepEqual({trace:actual.trace.map(([,v])=>v),...(completion?{reason:completion.value}:{latest:actual.output.value})},native)
      assert.deepEqual(records.filter(r=>r.job.kind==='owned-async-generator-turn').map(r=>r.job.reaction),
        ['intrinsic','yield','consumer','return-await','consumer'])
      assert.equal(records[0].after.queue[0].kind,'owned-async-pulse')
      assert.equal(records[0].after.queue[1].kind,'owned-async-generator-turn')
      assert.deepEqual(replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
        prefix:JSON.parse(JSON.stringify(records))},port).result,actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({descriptor,envelope},port),actual)
      assert.throws(()=>compile(source.replace('Promise.resolve(4)','pause(4)')), /Unsupported owned intrinsic async-generator source/)
      const forged=structuredClone(envelope)
      forged.modules[0].steps.find(s=>s[0]==='owned-async-generator-def')[2].code[0]=['await','external']
      assert.throws(()=>createLinkedModuleStepper(forged,port), /Invalid linked intrinsic async generator declaration/)
    }
  } finally {globalThis.fetch=saved}
})

test('linked async generator resumes through two yields and natural-return await before normal consumer completion', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url), entry = './entry.mjs'
  const port={exportRead:{module:entry,export:'latest',type:'number',cell:entry+':latest'}}
  const compile=(source,mode='owned-async-generator-completion')=>
    lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:source},entry,{ownedRecords:mode}))
  class Endpoint extends RpcTarget { run(request, options) { return runLinkedModuleDispatch(request, options) } }
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const fixture of ['exhaust','continue']){
      const source=readFileSync(new URL('async-generator/'+fixture+'.mjs',base),'utf8')
      const envelope=compile(source), descriptor=describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability,'portable-linked-module-owned-record/30')
      const machine=createLinkedModuleStepper(envelope,port),records=[]
      for(let step;(step=machine.step());)records.push(step)
      const actual=machine.result()
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        fileURLToPath(new URL('native/async-generator.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native,{trace:[1,10,11,12,4,13,14,5,15,4,16,50,17],latest:7})
      assert.deepEqual({trace:actual.trace.map(([,v])=>v),latest:actual.output.value},native)
      const terminal=records.find(r=>r.job.reaction==='natural-return')
      assert(terminal.signals.some(s=>s.kind==='owned-async-generator-turn'&&s.status==='return-pending'))
      assert.deepEqual(terminal.signals.filter(s=>s.kind==='observe').map(s=>s.value.value),[4])
      const jobs=records.filter(r=>r.job.kind==='owned-async-generator-turn').map(r=>r.job.reaction)
      assert.deepEqual(jobs,['intrinsic','yield','consumer','yield','consumer','natural-return','consumer'])
      assert.deepEqual(replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
        prefix:JSON.parse(JSON.stringify(records))},port).result,actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({descriptor,envelope},port),actual)
      assert.throws(()=>compile(source,'owned-async-generator'),/Invalid owned intrinsic async operation/)
      const forged=structuredClone(envelope)
      forged.modules[0].steps.find(s=>s[0]==='owned-async-generator-def')[2].format='portable-async-generator/2'
      assert.throws(()=>createLinkedModuleStepper(forged,port),/Invalid linked intrinsic async generator declaration/)
    }
  }finally{globalThis.fetch=saved}
})

test('queued direct async generator controls settle in FIFO with independent awaited consumers', async () => {
  const base=new URL('./lexical-callable-fixtures/owned-record/',import.meta.url),entry='./entry.mjs'
  const port={exportRead:{module:entry,export:'latest',type:'number',cell:entry+':latest'}}
  const source=readFileSync(new URL('async-generator-direct/entry.mjs',base),'utf8')
  const compile=text=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:text},entry,{ownedRecords:'owned-async-generator-direct'}))
  const envelope=compile(source),descriptor=describeLinkedModuleCapability(envelope)
  assert.equal(descriptor.capability,'portable-linked-module-owned-record/31')
  const work=createLinkedModuleStepper(envelope,port),records=[]
  for(let step;(step=work.step());)records.push(step)
  const result=work.result(),signals=records.flatMap(r=>r.signals)
  const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
    fileURLToPath(new URL('native/async-generator-direct.mjs',base))],
    {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
  assert.deepEqual(native,{trace:[1,10,11,12,4,false,4,13,23,true,14,{kind:'undefined'},true,50,15],latest:23})
  assert.deepEqual({trace:result.trace.map(([,v])=>v),latest:result.output.value},native)
  assert.deepEqual(records[0].signals.filter(s=>s.reaction==='queued').map(s=>[s.request,s.depth]),
    [['next',1],['return',2],['next',3]])
  assert(!records[0].signals.some(s=>s.kind==='owned-queued-async-settled'))
  assert.deepEqual(records.filter(r=>r.job.kind==='owned-queued-async-turn').map(r=>r.job.reaction),
    ['intrinsic','yield','return-await'])
  const published=signals.filter(s=>s.kind==='owned-queued-async-settled')
  assert.deepEqual(published.map(s=>[s.ticket,s.done,s.value]),[
    [entry+':first',false,{kind:'number',value:4}],
    [entry+':close',true,{kind:'number',value:23}],
    [entry+':last',true,{kind:'undefined'}],
  ])
  assert.deepEqual(signals.filter(s=>s.kind==='owned-queued-async-delivered').map(s=>s.ticket),
    published.map(s=>s.ticket))
  assert.deepEqual(records.find(r=>r.job.reaction==='return-await').signals.filter(s=>s.kind==='owned-queued-async-settled').map(s=>s.ticket),
    [entry+':close',entry+':last'])
  assert.deepEqual(replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
    prefix:JSON.parse(JSON.stringify(records))},port).result,result)
  assert.throws(()=>compile(source.replace('generator.return(23)','generator.next(23)')),/Invalid queued async generator operation/)
  assert.throws(()=>compile(source.replace('await first','await close')),/Invalid queued async generator operation/)
  assert.throws(()=>createLinkedModuleStepper(envelope,{...port,fixtureReply:{module:entry,fulfilled:true}}),/Invalid export read descriptor/)
  const forged=structuredClone(envelope)
  forged.modules[0].steps.find(s=>s[0]==='owned-async-request')[2]=entry+':values'
  assert.throws(()=>createLinkedModuleStepper(forged,port),/Invalid linked queued async generator operation/)
  class Endpoint extends RpcTarget { run(request, options) { return runLinkedModuleDispatch(request, options) } }
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({descriptor,envelope},port),result)
  }finally{globalThis.fetch=saved}
})

test('one queued async generator scheduler follows two admitted request tapes by head job and ordinal',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/',import.meta.url),entry='./entry.mjs'
  const port={exportRead:{module:entry,export:'latest',type:'number',cell:entry+':latest'}}
  const compile=(source,mode='owned-async-generator-queue')=>
    lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:source},entry,{ownedRecords:mode}))
  class Endpoint extends RpcTarget { run(request, options) { return runLinkedModuleDispatch(request, options) } }
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const [fixture,methods,jobs,expected] of [
      ['entry',['next','return','next'],['intrinsic','yield','return-await'],
        [1,10,11,12,4,false,4,13,23,true,14,{kind:'undefined'},true,50,15]],
      ['next-next-return',['next','next','return'],['intrinsic','yield','yield','return-await'],
        [1,10,11,12,4,false,13,5,false,4,14,23,true,50,15,16,17]],
    ]){
      const source=readFileSync(new URL('async-generator-direct/'+fixture+'.mjs',base),'utf8')
      const envelope=compile(source),descriptor=describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability,'portable-linked-module-owned-record/32')
      const stepper=createLinkedModuleStepper(envelope,port),records=[]
      for(let step;(step=stepper.step());)records.push(step)
      const result=stepper.result(),signals=records.flatMap(r=>r.signals)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        fileURLToPath(new URL('native/async-generator-direct.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native,{trace:expected,latest:23})
      assert.deepEqual({trace:result.trace.map(([,v])=>v),latest:result.output.value},native)
      assert.deepEqual(records[0].signals.filter(s=>s.reaction==='queued').map(s=>s.request),methods)
      assert(!records[0].signals.some(s=>s.kind==='owned-queued-async-settled'))
      assert.deepEqual(records.filter(r=>r.job.kind==='owned-queued-async-turn').map(r=>r.job.reaction),jobs)
      const settled=signals.filter(s=>s.kind==='owned-queued-async-settled')
      assert.deepEqual(settled.map(s=>s.ticket),signals.filter(s=>s.kind==='owned-queued-async-delivered').map(s=>s.ticket))
      assert.deepEqual(replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
        prefix:JSON.parse(JSON.stringify(records))},port).result,result)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record')).run({descriptor,envelope},port),result)
      if(fixture==='next-next-return'){
        assert.deepEqual(settled.map(s=>[s.done,s.value.value]),[[false,4],[false,5],[true,23]])
        assert.throws(()=>compile(source,'owned-async-generator-direct'),/Invalid queued async generator operation/)
        assert.throws(()=>compile(source.replace('generator.return(23)','generator.next(23)')),/Invalid queued async generator operation/)
        assert.throws(()=>compile(source.replace('generator.next(88)','generator.return(88)')),/Invalid queued async generator operation/)
        const downgrade=structuredClone(envelope)
        downgrade.format='portable-linked-module-owned-record/31'
        assert.throws(()=>createLinkedModuleStepper(downgrade,port),/Invalid linked queued async generator operation/)
      }
    }
  }finally{globalThis.fetch=saved}
})

test('checked class and tuple-spread/default modules compose through a bounded scalar-only seam',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/class-array-composition/',import.meta.url),entry='./entry.mjs'
  const source=Object.fromEntries([entry,'./state.mjs'].map(id=>[id,readFileSync(new URL('emitted/'+id.slice(2),base),'utf8')]))
  const compile=modules=>lowerLinkedModuleEnvelope(compileStaticGraph(modules,entry,{ownedRecords:'class-array-composition'}))
  const envelope=compile(source),descriptor=describeLinkedModuleCapability(envelope)
  assert.equal(descriptor.capability,'portable-linked-module-owned-class-array-composition/1')
  assert.deepEqual(descriptor.ownedComposition,{provider:'./state.mjs',consumer:entry,classes:1,instances:2,classCalls:3,
    arrays:4,arraySlots:6,spreadCalls:4,scalarJoins:1,steps:16})
  const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base))],
    {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
  assert.deepEqual(native,{trace:[10,14,16],ports:{explicitResult:18,sparseResult:18,missingResult:15,latest:2}})
  const saved=globalThis.fetch
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-class-array-composition')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const [name,value] of Object.entries(native.ports)){
      const port={exportRead:{module:entry,export:name,type:'number',cell:entry+':'+name}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());)steps.push(step)
      const result=machine.result(),ctor=steps.flatMap(s=>s.signals).filter(s=>s.kind==='owned-constructor-bind')
      assert.equal(result.output.value,value)
      assert.deepEqual(result.trace.map(([,v])=>v),native.trace)
      assert.equal(ctor.length,2)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-class-array-composition')).run({descriptor,envelope},port),result)
      assert.deepEqual(replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
        prefix:JSON.parse(JSON.stringify(steps))},port).result,result)
    }
    const forge=edit=>{
      const out=structuredClone(envelope)
      edit(out.modules.find(m=>m.url===entry),out.modules.find(m=>m.url==='./state.mjs'))
      assert.throws(()=>createLinkedModuleStepper(out),/Invalid linked bounded owned class\/array composition/)
    }
    forge((_,provider)=>provider.exports.push(['point','./state.mjs:Point']))
    forge((consumer)=>consumer.steps.push(['owned-setter-install','./entry.mjs:zero','val',[]]))
    forge((consumer)=>consumer.steps.find(op=>op[0]==='owned-array-def')[2]=Array.from({length:25},()=>['number',0]))
    const fakeDescriptor=structuredClone(descriptor)
    fakeDescriptor.ownedComposition.spreadCalls=3
    assert.throws(()=>runLinkedModuleDispatch({descriptor:fakeDescriptor,envelope}),/descriptor mismatch/)
    assert.throws(()=>compile({...source,[entry]:source[entry].replace('observe(total);','await Promise.resolve(0);\nobserve(total);')}),
      /Unsupported owned record syntax/)
    assert.throws(()=>compileStaticGraph(source,entry,{ownedRecords:'class-array-composition',asyncDag:'queued'}),
      /separate bounded module profile/)
  }finally{globalThis.fetch=saved}
})

test('one checked TypeScript module feeds an owned class field into the array/default frame without exporting handles',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/class-array-local-composition/',import.meta.url), entry='./entry.mjs'
  const emitted=readFileSync(new URL('emitted/entry.mjs',base),'utf8')
  assert.equal(ts.version,'5.9.3')
  const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
    module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
    isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
  const program=ts.createProgram([fileURLToPath(new URL('typed/entry.mts',base))],options)
  assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
  const js=[]
  assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js.push(data)}).emitSkipped,false)
  assert.deepEqual(js,[emitted])
  const compile=source=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:source},entry,{ownedRecords:'class-array-local-composition'}))
  const envelope=compile(emitted),descriptor=describeLinkedModuleCapability(envelope)
  assert.equal(descriptor.capability,'portable-linked-module-owned-class-array-composition/2')
  assert.deepEqual(descriptor.ownedComposition,{module:entry,classes:1,instances:1,arrays:4,arraySlots:5,classCalls:1,
    spreadCalls:3,classArgumentReads:2,steps:13})
  const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base))],
    {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
  assert.deepEqual(native,{trace:[10,25],ports:{copied:18,latest:25,withHole:26},copyHasFirst:true})
  const saved=globalThis.fetch
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-local-class-array')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const [name,value] of Object.entries(native.ports)){
      const port={exportRead:{module:entry,export:name,type:'number',cell:entry+':'+name}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());)steps.push(step)
      const result=machine.result(),signals=steps.flatMap(s=>s.signals)
      assert.deepEqual(result.trace.map(([,v])=>v),native.trace)
      assert.equal(result.output.value,value)
      assert.deepEqual(signals.filter(s=>s.kind==='owned-call').map(s=>s.argument),
        [[{kind:'undefined'},8],[7],[7,{kind:'undefined'}]])
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-local-class-array')).run({descriptor,envelope},port),result)
      assert.deepEqual(replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
        prefix:JSON.parse(JSON.stringify(steps))},port).result,result)
    }
    const forge=edit=>{
      const out=structuredClone(envelope)
      edit(out.modules[0])
      assert.throws(()=>createLinkedModuleStepper(out),/Invalid linked bounded owned class\/array composition/)
    }
    forge(m=>m.exports.push(['point','./entry.mjs:point']))
    forge(m=>m.exports.push(['pair','./entry.mjs:pair']))
    forge(m=>m.steps.find(op=>op[0]==='owned-array-def'&&op[1]==='./entry.mjs:copy')[2]=[['owned-array-spread','./entry.mjs:point']])
    forge(m=>m.steps.find(op=>op[0]==='init'&&op[1]==='./entry.mjs:latest')[2][2][0]=['owned-property','./entry.mjs:sparse','0'])
    const over={...descriptor,ownedComposition:{...descriptor.ownedComposition,arraySlots:4}}
    assert.throws(()=>runLinkedModuleDispatch({descriptor:over,envelope}),/descriptor mismatch/)
    assert.throws(()=>compile('await Promise.resolve(0);\n'+emitted),/Unsupported owned record syntax/)
  }finally{globalThis.fetch=saved}
})

test('a checked ESM class/array/default body waits for one intrinsic TLA scalar dependency',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/class-array-intrinsic-composition/',import.meta.url),entry='./entry.mjs'
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-intrinsic-class-array')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const fixture of ['success','failure']){
      const source=Object.fromEntries([entry,'./state.mjs'].map(id=>[id,readFileSync(new URL(fixture+'/emitted/'+id.slice(2),base),'utf8')]))
      assert.equal(ts.version,'5.9.3')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram(['entry','state'].map(id=>fileURLToPath(new URL(fixture+'/typed/'+id+'.mts',base))),options)
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      const js={}
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js['./'+file.split('/').at(-1)]=data}).emitSkipped,false)
      assert.deepEqual(js,source)
      const envelope=lowerLinkedModuleEnvelope(compileStaticGraph(source,entry,{ownedRecords:'class-array-intrinsic-composition'}))
      const descriptor=describeLinkedModuleCapability(envelope)
      const prior=readFileSync(new URL('lexical-callable-fixtures/owned-record/class-array-local-composition/emitted/entry.mjs',import.meta.url),'utf8')
      const control=lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:prior},entry,{ownedRecords:'class-array-local-composition'}))
      // Apart from the imported observation, the same private heap body
      // executes exactly the v2 Construct/Array/Default instructions.
      assert.deepEqual(envelope.modules.find(m=>m.url===entry).steps.slice(1),control.modules[0].steps)
      assert.equal(descriptor.capability,'portable-linked-module-owned-class-array-composition/3')
      assert.equal(descriptor.awaits,1)
      assert.deepEqual(descriptor.ownedComposition.asyncProvider,{module:'./state.mjs',export:'ready',cell:'./state.mjs:ready'})
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native.timeline,fixture==='success'?[1,'pulse',3,7,10,25]:[1,'pulse'])
      const outputs=fixture==='success'?native.ports:{latest:undefined}
      for(const [name,value] of Object.entries(outputs)){
        const port={exportRead:{module:entry,export:name,type:'number',cell:entry+':'+name}}
        const machine=createLinkedModuleStepper(envelope,port),steps=[]
        for(let step;(step=machine.step());)steps.push(step)
        const result=machine.result()
        assert.deepEqual(result.trace.map(([,v])=>v),native.trace)
        assert.equal(result.output?.value,value)
        assert.equal(steps[0].after.modules.find(m=>m.url===entry).status,'waiting')
        assert.deepEqual(steps.flatMap(s=>s.signals.filter(r=>r.kind==='intrinsic-dependency-step').map(r=>r.job.kind)),
          ['start','resume','settle'])
        assert.ok(steps.slice(0,2).every(step=>step.after.cells.filter(c=>c.id.startsWith(entry+':')&&c.id!==entry+':pair').every(c=>c.contents.kind==='uninitialized')))
        assert.equal(steps[1].after.cells.find(c=>c.id==='./state.mjs:ready').contents.kind,fixture==='success'?'number':'uninitialized')
        const last=steps.at(-1)
        if(fixture==='failure'){
          assert.deepEqual(result,{status:'SourceThrow',trace:[['./state.mjs',1]],rejectionOrigin:'./state.mjs',rejection:native.reason})
          assert.ok(last.after.cells.filter(c=>c.id!==entry+':pair').every(c=>c.contents.kind==='uninitialized'))
          assert.ok(!steps.some(s=>s.signals.some(r=>['owned-constructor-bind','owned-array-allocation','owned-call'].includes(r.kind))))
        }else{
          assert.ok(last.signals.findIndex(r=>r.kind==='intrinsic-dependency-settled')<
            last.signals.findIndex(r=>r.kind==='owned-constructor-bind'))
        }
        assert.deepEqual(await RPC(http('https://fixture.invalid/owned-intrinsic-class-array')).run({descriptor,envelope},port),result)
        assert.deepEqual(replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
          prefix:JSON.parse(JSON.stringify(steps))},port).result,result)
      }
      const forged=structuredClone(envelope)
      forged.modules.find(m=>m.url==='./state.mjs').steps[1]=['pause',1]
      assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked bounded owned class\/array composition/)
      const port={exportRead:{module:entry,export:'latest',type:'number',cell:entry+':latest'}}
      assert.throws(()=>createLinkedModuleStepper(envelope,{...port,fixtureReply:{module:'./state.mjs',fulfilled:true}}),
        /Invalid export read descriptor/)
    }
  }finally{globalThis.fetch=saved}
})

test('awaited imported constructor scalar flows into owned class fields and the array/default frame',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/class-array-imported-constructor/',import.meta.url),entry='./entry.mjs'
  const compile=source=>lowerLinkedModuleEnvelope(compileStaticGraph(source,entry,{ownedRecords:'class-array-imported-constructor'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-imported-constructor')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const [fixture,payload] of [['seven',7],['zero',0],['failure',null]]){
      const source=Object.fromEntries([entry,'./state.mjs'].map(id=>[id,readFileSync(new URL(fixture+'/emitted/'+id.slice(2),base),'utf8')]))
      assert.equal(ts.version,'5.9.3')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram(['entry','state'].map(id=>fileURLToPath(new URL(fixture+'/typed/'+id+'.mts',base))),options)
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      const js={}
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js['./'+file.split('/').at(-1)]=data}).emitSkipped,false)
      assert.deepEqual(js,source)
      const envelope=compile(source),descriptor=describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability,'portable-linked-module-owned-class-array-composition/4')
      assert.equal(descriptor.ownedComposition.constructorScalarReads,1)
      assert.deepEqual(envelope.modules.find(m=>m.url===entry).steps.find(op=>op[0]==='owned-class-construct')[3],['cell','./state.mjs:ready'])
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native.timeline,payload===null?[1,'pulse']:[1,'pulse',3,payload+3,payload*3+4])
      for(const [name,value] of Object.entries(native.ports??{latest:undefined})){
        const port={exportRead:{module:entry,export:name,type:'number',cell:entry+':'+name}}
        const machine=createLinkedModuleStepper(envelope,port),steps=[]
        for(let step;(step=machine.step());)steps.push(step)
        const result=machine.result()
        assert.deepEqual(result.trace.map(([,v])=>v),native.trace)
        assert.equal(result.output?.value,value)
        assert.ok(steps.slice(0,2).every(s=>s.signals.every(r=>r.kind!=='owned-constructor-enter')))
        if(payload===null){
          assert.deepEqual(result,{status:'SourceThrow',trace:[['./state.mjs',1]],rejectionOrigin:'./state.mjs',rejection:native.reason})
          assert.ok(steps.every(s=>s.signals.every(r=>!['owned-constructor-enter','owned-call','owned-array-allocation'].includes(r.kind))))
        }else{
          assert.deepEqual(steps[1].after.cells.find(c=>c.id==='./state.mjs:ready').contents,{kind:'number',value:payload})
          const final=steps.at(-1).signals
          const construct=final.findIndex(r=>r.kind==='owned-constructor-enter')
          assert.ok(construct>final.findIndex(r=>r.kind==='intrinsic-dependency-settled'))
          assert.deepEqual(final[construct].argument,{kind:'number',value:payload})
          assert.deepEqual(final.filter(s=>s.kind==='owned-call').map(s=>s.argument),
            [[{kind:'undefined'},8],[payload],[payload,{kind:'undefined'}]])
        }
        assert.deepEqual(await RPC(http('https://fixture.invalid/owned-imported-constructor')).run({descriptor,envelope},port),result)
        assert.deepEqual(replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
          prefix:JSON.parse(JSON.stringify(steps))},port).result,result)
      }
      const forged=structuredClone(envelope)
      forged.modules.find(m=>m.url===entry).steps.find(op=>op[0]==='owned-class-construct')[3]=['cell','./entry.mjs:latest']
      assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked bounded owned class\/array composition/)
      assert.throws(()=>compile({...source,'./state.mjs':source['./state.mjs'].replace(/ready = \d+/,'ready = undefined')}),
        /Expected scalar provider literal/)
    }
  }finally{globalThis.fetch=saved}
})

test('same-module owned data survives genuine intrinsic suspension with no replayed prefix',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/class-array-owned-resume/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'class-array-owned-resume'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-module-resume')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const fixture of ['success','failure']){
      const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
      assert.equal(ts.version,'5.9.3')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      let js
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
      assert.equal(js,code)
      const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability,'portable-linked-module-owned-class-array-composition/5')
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native.trace,fixture==='success'?[10,'pulse',4,5]:[10,'pulse'])
      for(const [name,value] of Object.entries(native.ports??{withHole:undefined})){
        const port={exportRead:{module:entry,export:name,cell:entry+':'+name,type:'number'}}
        const machine=createLinkedModuleStepper(envelope,port),steps=[]
        for(let step;(step=machine.step());)steps.push(step)
        const result=machine.result()
        const [start,resume,settle]=steps
        const owner={module:entry,site:descriptor.ownedComposition.awaitSite,occurrence:1}
        assert.equal(steps.length,3)
        assert.deepEqual(start.after.ownedSuspension,owner)
        assert.deepEqual(start.after.cells.find(c=>c.id===port.exportRead.cell).contents,{kind:'uninitialized'})
        assert.deepEqual(start.after.intrinsicDependency.queue.map(j=>[j.kind,j.url]),[['resume',entry]])
        assert.deepEqual(resume.signals.find(s=>s.kind==='resume-owned-module'),{kind:'resume-owned-module',...owner,fulfilled:fixture==='success'})
        assert.equal(resume.after.ownedSuspension,undefined)
        assert.deepEqual(resume.after.intrinsicDependency.queue.map(j=>[j.kind,j.url]),[['settle',entry]])
        assert.deepEqual(result.trace.map(([,v])=>v),native.trace.filter(v=>typeof v==='number'))
        assert.equal(result.output?.value,value)
        const all=steps.flatMap(s=>s.signals)
        const enters=all.filter(s=>s.kind==='owned-constructor-enter')
        assert.equal(enters.length,1)
        assert.equal(start.signals.includes(enters[0]),true)
        assert.deepEqual(settle.after.intrinsicDependency.queue,[])
        if(fixture==='success'){
          assert.deepEqual(all.filter(s=>s.kind==='owned-member-reference').map(s=>s.receiver),[enters[0].receiver,enters[0].receiver])
          assert.deepEqual(resume.signals.filter(s=>s.kind==='owned-call').map(s=>s.argument),[[0],[0,{kind:'undefined'}]])
          assert.ok(resume.signals.some(s=>s.kind==='owned-record-write'&&s.cell===entry+':point'&&s.value.value===0))
        }else{
          assert.deepEqual(result,{status:'SourceThrow',trace:[[entry,10]],rejectionOrigin:entry,rejection:native.reason})
          assert.equal(all.some(s=>['owned-record-write','owned-array-allocation','owned-call','init'].includes(s.kind)),false)
        }
        assert.deepEqual(await RPC(http('https://fixture.invalid/owned-module-resume')).run({descriptor,envelope},port),result)
        const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
        assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
        replay.prefix[0].after.ownedSuspension.occurrence=2
        assert.throws(()=>replayLinkedModulePrefix(envelope,replay,port),/mismatch/i)
      }
      const forged=structuredClone(envelope)
      forged.modules[0].steps.find(s=>s[0]==='owned-set-effect')[1][2]='different'
      assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked bounded owned/)
      assert.throws(()=>compile(code.replace('const point = new Point(7);','const Promise = 0; const point = new Point(7);')), /Invalid bounded owned/)
      assert.throws(()=>compile(code.replace(/await Promise[^;]+;/,'await Promise.resolve(1); await Promise.resolve(1);')), /Invalid bounded owned/)
    }
  }finally{globalThis.fetch=saved}
})

test('two intrinsic sites retain the same private body frame through precise failure PCs',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/class-array-multi-resume/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'class-array-owned-resume'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-multi-resume')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const [fixture,order,reason] of [
      ['success',[10,'pulse-1',11,'pulse-2',4,5],undefined],
      ['first-reject',[10,'pulse-1','pulse-2'],41],
      ['second-reject',[10,'pulse-1',11,'pulse-2'],42],
    ]){
      const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
      assert.equal(ts.version,'5.9.3')
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      let js
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
      assert.equal(js,code)
      const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability,'portable-linked-module-owned-class-array-composition/6')
      const sites=envelope.modules[0].steps.flatMap(([op],i)=>op==='promise-await'?[i]:[])
      assert.deepEqual(descriptor.ownedComposition.awaitSites,sites)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual([native.trace,native.reason],[order,reason])
      const port={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());){
        steps.push(step)
        if(step.after.intrinsicDependency.queue.length)assert.throws(()=>machine.result(),/still has queued/)
      }
      const result=machine.result(),expectedCount=reason===41?1:2
      assert.equal(steps.length,expectedCount+2)
      const all=steps.flatMap(s=>s.signals),owners=sites.slice(0,expectedCount).map((site,i)=>({module:entry,site,occurrence:i+1}))
      assert.deepEqual(steps.flatMap(s=>s.after.ownedSuspension?[s.after.ownedSuspension]:[]),owners)
      assert.deepEqual(all.filter(s=>s.kind==='resume-owned-module'),
        owners.map((owner,i)=>({kind:'resume-owned-module',...owner,fulfilled:reason===undefined||i<expectedCount-1})))
      assert.equal(all.filter(s=>s.kind==='owned-constructor-enter').length,1)
      assert.equal(all.filter(s=>s.kind==='owned-array-allocation').length,1)
      assert.deepEqual(all.filter(s=>s.kind==='owned-array-spread').map(s=>s.cell),Array(reason===41?0:reason===42?1:2).fill(entry+':hole'))
      assert.deepEqual(all.filter(s=>s.kind==='owned-record-write').map(s=>[s.cell,s.value.value]),
        (reason===41?[]:reason===42?[2]:[2,0]).map(n=>[entry+':point',n]))
      const receivers=all.filter(s=>s.kind==='owned-member-reference').map(s=>s.receiver)
      assert.deepEqual(receivers,Array(reason===undefined?2:1).fill(all.find(s=>s.kind==='owned-constructor-enter').receiver))
      assert.deepEqual(result.trace.map(([,v])=>v),order.filter(v=>typeof v==='number'))
      assert.equal(result.output?.value,native.output)
      assert.equal(result.rejection,reason)
      assert.equal(steps.at(-1).after.cells.find(c=>c.id===port.exportRead.cell).contents.kind,reason===undefined?'number':'uninitialized')
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-multi-resume')).run({descriptor,envelope},port),result)
      const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
      assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
      if(expectedCount===2){
        replay.prefix[1].after.ownedSuspension.site=sites[0]
        assert.throws(()=>replayLinkedModulePrefix(envelope,replay,port),/mismatch/i)
      }
      const v5=structuredClone(envelope)
      v5.format='portable-linked-module-owned-class-array-composition/5'
      assert.throws(()=>createLinkedModuleStepper(v5),/Invalid linked bounded owned/)
      assert.throws(()=>compile(code.replace('const hole = [,];','').replace('await Promise.'+(reason===42?'reject(42)':'resolve(12)')+';','$& const hole = [,];')),/Invalid bounded owned|Invalid owned/)
    }
  }finally{globalThis.fetch=saved}
})

test('private Array IteratorRecord resumes its live cursor rather than freezing length or restarting',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/array-cursor-resume/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'array-cursor-resume'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-array-cursor-resume')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const [fixture,expected] of [['success',9],['zero',0],['failure',undefined]]){
      const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
      assert.equal(ts.version,'5.9.3')
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      let js
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
      assert.equal(js,code)
      const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability,'portable-linked-module-owned-array-continuation/1')
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native.trace,expected===undefined?[5,'pulse']:[5,'pulse',expected])
      const port={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());){
        steps.push(step)
        if(step.after.intrinsicDependency.queue.length)assert.throws(()=>machine.result(),/still has queued/)
      }
      const result=machine.result(),rows=entry+':rows',cursor=entry+':it'
      const [start,resume,settle]=steps
      assert.equal(steps.length,3)
      assert.deepEqual(start.after.ownedSuspension,{module:entry,site:descriptor.ownedComposition.awaitSites[0],occurrence:1})
      assert.deepEqual(start.after.ownedCursors,[{cell:cursor,array:rows,index:1}])
      assert.deepEqual(start.after.cells.find(c=>c.id===cursor).contents,{kind:'owned-array-cursor'})
      assert.deepEqual(resume.after.ownedCursors,[{cell:cursor,array:rows,index:expected===undefined?1:2}])
      assert.deepEqual(settle.after.intrinsicDependency.queue,[])
      const all=steps.flatMap(s=>s.signals)
      assert.deepEqual(all.filter(s=>s.kind==='owned-array-allocation').map(s=>[s.cell,s.length]),[[rows,1]])
      assert.deepEqual(all.filter(s=>s.kind==='owned-cursor-next').map(s=>[s.cell,s.array,s.index,s.value.value]),
        (expected===undefined?[5]:[5,expected]).map((n,i)=>[cursor,rows,i,n]))
      assert.deepEqual(result.trace.map(([,v])=>v),native.trace.filter(v=>typeof v==='number'))
      assert.equal(result.output?.value,native.output)
      assert.equal(result.rejection,native.reason)
      assert.equal(settle.after.cells.find(c=>c.id===port.exportRead.cell).contents.kind,expected===undefined?'uninitialized':'number')
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-array-cursor-resume')).run({descriptor,envelope},port),result)
      const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
      assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
      replay.prefix[0].after.ownedCursors[0].index=0
      assert.throws(()=>replayLinkedModulePrefix(envelope,replay,port),/mismatch/i)
      const forged=structuredClone(envelope)
      const body=forged.modules[0].steps
      body.splice(body.findIndex(s=>s[0]==='promise-await'),0,body.find(s=>s[0]==='owned-cursor-next').slice())
      assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked owned array continuation/)
      assert.throws(()=>compile(code.replace('const it = rows.values();','export const it = rows.values();')), /Invalid bounded owned/)
      assert.throws(()=>compile(code.replace('export const latest = it.next().value;','const extra = it.next().value; export const latest = it.next().value;')), /Invalid bounded owned/)
    }
  }finally{globalThis.fetch=saved}
})

test('bounded ordinary for-of resumes the same lexical body site through a live Array cursor',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/array-for-of-resume/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'array-for-of-resume'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-array-for-of')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const [fixture,timeline,reads,count] of [
      ['success',[5,'pulse-1',9,'pulse-2',9],[5,9],2],
      ['reject',[5,'pulse-1',9,'pulse-2'],[5,9],2],
      ['skip',[5,8,'pulse-1','pulse-2'],[5],0],
      ['every',[5,'pulse-1',9,'pulse-2',99,9],[5,9,99],3],
    ]){
      const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
      assert.equal(ts.version,'5.9.3')
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      let js
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
      assert.equal(js,code)
      const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope),shape=descriptor.ownedComposition
      assert.equal(descriptor.capability,'portable-linked-module-owned-array-continuation/2')
      assert.equal(descriptor.awaits,1)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native.trace,timeline)
      const port={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());){
        steps.push(step)
        if(step.after.intrinsicDependency.queue.length)assert.throws(()=>machine.result(),/still has queued/)
      }
      assert.equal(steps.length,count+2)
      const result=machine.result(),all=steps.flatMap(s=>s.signals),owners=Array.from({length:count},(_,i)=>({
        module:entry,site:shape.loopIndex,occurrence:i+1,bodySite:shape.bodySite,
      }))
      assert.deepEqual(steps.flatMap(s=>s.after.ownedSuspension?[s.after.ownedSuspension]:[]),owners)
      assert.deepEqual(steps.flatMap(s=>s.after.ownedLoop?[s.after.ownedLoop]:[]),
        owners.map(o=>({array:shape.array,index:o.occurrence,pc:o.bodySite+1})))
      assert.deepEqual(all.filter(s=>s.kind==='resume-owned-module'),
        owners.map((o,i)=>({kind:'resume-owned-module',...o,fulfilled:fixture!=='reject'||i===0})))
      assert.deepEqual(all.filter(s=>s.kind==='owned-for-of-next').map(s=>[s.cell,s.index,s.value.value]),
        reads.map((n,i)=>[shape.array,i,n]))
      assert.equal(all.filter(s=>s.kind==='owned-array-allocation').length,1)
      assert.deepEqual(all.filter(s=>s.kind==='owned-record-write').map(s=>[s.cell,s.key,s.value.value]),count?[[shape.array,'1',9]]:[])
      assert.equal(all.find(s=>s.kind==='owned-for-of-complete')?.result,fixture==='reject'?undefined:fixture==='every'?'exhausted':'break')
      assert.deepEqual(result.trace.map(([,v])=>v),timeline.filter(v=>typeof v==='number'))
      assert.equal(result.output?.value,native.output)
      assert.equal(result.rejection,native.reason)
      assert.equal(steps.at(-1).after.cells.find(c=>c.id===port.exportRead.cell).contents.kind,fixture==='reject'?'uninitialized':'number')
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-array-for-of')).run({descriptor,envelope},port),result)
      const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
      assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
      if(count){
        replay.prefix[0].after.ownedLoop.index=0
        assert.throws(()=>replayLinkedModulePrefix(envelope,replay,port),/mismatch/i)
      }
      const forged=structuredClone(envelope)
      forged.modules[0].steps[shape.loopIndex][3]=4
      assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked bounded owned async/)
      assert.throws(()=>compile(code.replace('for (const item of rows)','for await (const item of rows)')), /Invalid bounded owned async/)
    }
  }finally{globalThis.fetch=saved}
})

test('suspended for-of runs authored finally once per visit and preserves typed abrupt completion',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/array-for-of-finally/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'array-for-of-resume'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-array-finally')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const [fixture,timeline,completions] of [
      ['success',[5,'pulse-1',60,70,9,'pulse-2',60,70,9],[['normal','normal'],['break','normal']]],
      ['reject',[5,'pulse-1',60,70,9,'pulse-2',70],[['normal','normal'],['throw','normal']]],
      ['override',[5,'pulse-1',60,70,9,'pulse-2',70,9],[['normal','normal'],['throw','break']]],
      ['continue',[5,'pulse-1',60,70,9,'pulse-2',60,70,99,60,70,9],[['continue','normal'],['normal','normal'],['normal','normal']]],
    ]){
      const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
      assert.equal(ts.version,'5.9.3')
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      let js
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
      assert.equal(js,code)
      const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope),shape=descriptor.ownedComposition
      assert.equal(descriptor.capability,'portable-linked-module-owned-array-continuation/3')
      assert.equal(descriptor.awaits,1)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native.trace,timeline)
      const port={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());){
        steps.push(step)
        if(step.after.intrinsicDependency.queue.length)assert.throws(()=>machine.result(),/still has queued/)
      }
      const result=machine.result(),all=steps.flatMap(s=>s.signals)
      assert.equal(steps.length,completions.length+2)
      assert.deepEqual(steps.flatMap(s=>s.after.ownedSuspension?[s.after.ownedSuspension]:[]),
        completions.map((_,i)=>({module:entry,site:shape.loopIndex,occurrence:i+1,bodySite:shape.bodySite})))
      assert.deepEqual(all.filter(s=>s.kind==='owned-loop-finally').map(s=>[s.cell,s.index,s.pending,s.cleanup]),
        completions.map(([pending,cleanup],i)=>[shape.array,i,pending,cleanup]))
      assert.equal(all.filter(s=>s.kind==='owned-array-allocation').length,1)
      assert.equal(all.filter(s=>s.kind==='owned-for-of-next').length,completions.length)
      assert.deepEqual(result.trace.map(([,v])=>v),timeline.filter(v=>typeof v==='number'))
      assert.equal(result.output?.value,native.output)
      assert.equal(result.rejection,native.reason)
      assert.equal(steps.at(-1).after.cells.find(c=>c.id===port.exportRead.cell).contents.kind,fixture==='reject'?'uninitialized':'number')
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-array-finally')).run({descriptor,envelope},port),result)
      const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
      assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
      replay.prefix[1].signals.find(s=>s.kind==='owned-loop-finally').pending='return'
      assert.throws(()=>replayLinkedModulePrefix(envelope,replay,port),/mismatch/i)
      const v2=structuredClone(envelope)
      v2.format='portable-linked-module-owned-array-continuation/2'
      assert.throws(()=>createLinkedModuleStepper(v2),/Invalid linked bounded owned async/)
      const asyncCleanup=compile(code.replace('observe(70);','await Promise.resolve(70);'))
      assert.equal(asyncCleanup.format,'portable-linked-module-owned-array-continuation/4')
      asyncCleanup.format=envelope.format
      assert.throws(()=>createLinkedModuleStepper(asyncCleanup),/Invalid linked bounded owned async/)
    }
  }finally{globalThis.fetch=saved}
})

test('awaited loop cleanup owns its PC and pending completion until the intrinsic reaction',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/array-for-of-await-finally/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'array-for-of-resume'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-array-await-finally')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    const prefix=[5,'pulse-1',60,70,'pulse-2',71,9,'pulse-3']
    for(const [fixture,suffix,pending,reason,origin] of [
      ['success',[60,70,'pulse-4',71,9],'break',undefined,undefined],
      ['body-reject',[70,'pulse-4',71],'throw',42,'body'],
      ['cleanup-reject',[60,70,'pulse-4'],'break',99,'cleanup'],
      ['both-reject',[70,'pulse-4'],'throw',99,'cleanup'],
    ]){
      const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
      assert.equal(ts.version,'5.9.3')
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      let js
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
      assert.equal(js,code)
      const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope),shape=descriptor.ownedComposition
      assert.equal(descriptor.capability,'portable-linked-module-owned-array-continuation/4')
      assert.equal(descriptor.awaits,2)
      assert.equal(shape.bodySite,shape.cleanupSite) // Equal local PC does not conflate two frames.
      assert.equal(shape.reactionLimit,shape.arrayLength*2)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native.trace,[...prefix,...suffix])
      const port={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());){
        steps.push(step)
        if(step.after.intrinsicDependency.queue.length)assert.throws(()=>machine.result(),/still has queued/)
      }
      const result=machine.result(),all=steps.flatMap(s=>s.signals)
      assert.equal(steps.length,6)
      const phases=['body','cleanup','body','cleanup']
      const owners=phases.map((phase,i)=>({module:entry,site:shape.loopIndex,occurrence:i+1,
        bodySite:phase==='body'?shape.bodySite:shape.cleanupSite,phase}))
      assert.deepEqual(steps.flatMap(s=>s.after.ownedSuspension?[s.after.ownedSuspension]:[]),owners)
      assert.deepEqual(steps.slice(0,4).map(s=>[s.after.ownedLoop.index,s.after.ownedLoop.cleanup?.pending.kind]),
        [[1,undefined],[1,'continue'],[2,undefined],[2,pending]])
      assert.deepEqual(all.filter(s=>s.kind==='resume-owned-module'),
        owners.map((o,i)=>({kind:'resume-owned-module',...o,fulfilled:i<2||i===2&&pending!=='throw'||i===3&&origin!=='cleanup'})))
      assert.deepEqual(all.filter(s=>s.kind==='owned-loop-finally').map(s=>[s.index,s.pending,s.cleanup]),
        [[0,'continue','normal'],[1,pending,origin==='cleanup'?'throw':'normal']])
      assert.deepEqual(all.filter(s=>s.kind==='owned-for-of-next').map(s=>[s.index,s.value.value]),[[0,5],[1,9]])
      assert.equal(all.filter(s=>s.kind==='owned-array-allocation').length,1)
      if(origin){
        const thrown=all.find(s=>s.kind==='owned-loop-propagate-rejection')
        assert.deepEqual(thrown.origin,{pc:shape.loopIndex,occurrence:origin==='cleanup'?4:3,phase:origin,bodySite:1})
        assert.equal(thrown.value,reason)
      }
      assert.deepEqual(result.trace.map(([,v])=>v),native.trace.filter(v=>typeof v==='number'))
      assert.equal(result.output?.value,native.output)
      assert.equal(result.rejection,reason)
      assert.equal(result.rejection,native.reason)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-array-await-finally')).run({descriptor,envelope},port),result)
      const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
      assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
      replay.prefix[3].after.ownedSuspension.phase='body'
      assert.throws(()=>replayLinkedModulePrefix(envelope,replay,port),/mismatch/i)
      const forged=structuredClone(envelope)
      forged.modules[0].steps[shape.loopIndex][5]--
      assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked bounded owned async/)
      assert.throws(()=>compile(code.replace('observe(71);','await Promise.resolve(71);')), /Invalid bounded owned async/)
    }
  }finally{globalThis.fetch=saved}
})

test('nested loop cleanup stack hands inner completion to the awaited outer region',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/array-for-of-nested-finally/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'array-for-of-resume'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-array-nested-finally')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    const prefix=[5,'pulse-1',60,69,70,'pulse-2',71,9,'pulse-3']
    for(const [fixture,suffix,transitions,reason,origin] of [
      ['success',[60,69,70,'pulse-4',71,9],['break','normal','break','normal'],undefined,undefined],
      ['body-reject',[69,70,'pulse-4',71],['throw','normal','throw','normal'],42,'body'],
      ['inner-override',[69,70,'pulse-4',71,9],['throw','break','break','normal'],undefined,undefined],
      ['outer-reject',[69,70,'pulse-4'],['throw','break','break','throw'],99,'outer-cleanup'],
    ]){
      const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
      assert.equal(ts.version,'5.9.3')
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      let js
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
      assert.equal(js,code)
      const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope),shape=descriptor.ownedComposition
      assert.equal(descriptor.capability,'portable-linked-module-owned-array-continuation/5')
      assert.equal(shape.cleanupDepth,2)
      assert.equal(shape.bodySite,shape.cleanupSite)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native.trace,[...prefix,...suffix])
      const port={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());){
        steps.push(step)
        if(step.after.intrinsicDependency.queue.length)assert.throws(()=>machine.result(),/still has queued/)
      }
      const result=machine.result(),all=steps.flatMap(s=>s.signals)
      assert.equal(steps.length,6)
      const regions=['body','outer-cleanup','body','outer-cleanup']
      assert.deepEqual(steps.flatMap(s=>s.after.ownedSuspension?[s.after.ownedSuspension]:[]),
        regions.map((region,i)=>({module:entry,site:shape.loopIndex,occurrence:i+1,
          bodySite:shape.bodySite,phase:region==='body'?'body':'cleanup',region})))
      assert.deepEqual(steps.slice(0,4).map(s=>[s.after.ownedLoop.index,s.after.ownedLoop.cleanup?.pending.kind,s.after.ownedLoop.cleanup?.region]),
        [[1,undefined,undefined],[1,'continue','outer-cleanup'],[2,undefined,undefined],[2,transitions[2],'outer-cleanup']])
      assert.deepEqual(all.filter(s=>s.kind==='owned-loop-finally').map(s=>[s.index,s.region,s.pending,s.cleanup]),
        [[0,'inner-cleanup','continue','normal'],[0,'outer-cleanup','continue','normal'],
          [1,'inner-cleanup',...transitions.slice(0,2)],[1,'outer-cleanup',...transitions.slice(2)]])
      assert.deepEqual(all.filter(s=>s.kind==='owned-for-of-next').map(s=>[s.index,s.value.value]),[[0,5],[1,9]])
      assert.equal(all.filter(s=>s.kind==='owned-array-allocation').length,1)
      if(origin){
        const thrown=all.find(s=>s.kind==='owned-loop-propagate-rejection')
        assert.equal(thrown.origin.region,origin)
        assert.equal(thrown.value,reason)
      }
      assert.deepEqual(result.trace.map(([,v])=>v),native.trace.filter(v=>typeof v==='number'))
      assert.equal(result.output?.value,native.output)
      assert.equal(result.rejection,reason)
      assert.equal(result.rejection,native.reason)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-array-nested-finally')).run({descriptor,envelope},port),result)
      const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
      assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
      replay.prefix[3].after.ownedSuspension.region='inner-cleanup'
      assert.throws(()=>replayLinkedModulePrefix(envelope,replay,port),/mismatch/i)
      const forged=structuredClone(envelope)
      forged.modules[0].steps[shape.loopIndex][6].push(['await',[true,1]])
      assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked bounded owned async/)
    }
  }finally{globalThis.fetch=saved}
})

test('both nested cleanup regions await independently and preserve actual rejection precedence',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/array-for-of-double-finally/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'array-for-of-resume'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-array-double-finally')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    const prefix=[5,'pulse-1',60,69,'pulse-2',73,70,'pulse-3',71,9,'pulse-4']
    for(const [fixture,suffix,innerValue,outerValue,reason,origin] of [
      ['success',[60,69,'pulse-5',73,70,'pulse-6',71,9],undefined,undefined,undefined,undefined],
      ['body-reject',[69,'pulse-5',73,70,'pulse-6',71],42,42,42,'body'],
      ['inner-reject',[69,'pulse-5',70,'pulse-6',71],42,77,77,'inner-cleanup'],
      ['both-cleanup-reject',[69,'pulse-5',70,'pulse-6'],42,77,99,'outer-cleanup'],
    ]){
      const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
      assert.equal(ts.version,'5.9.3')
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      let js
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
      assert.equal(js,code)
      const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope),shape=descriptor.ownedComposition
      assert.equal(descriptor.capability,'portable-linked-module-owned-array-continuation/6')
      assert.equal(descriptor.awaits,3)
      assert.equal(shape.reactionLimit,shape.arrayLength*3)
      assert.equal(shape.innerCleanupSite,shape.bodySite)
      assert.equal(shape.cleanupSite,shape.bodySite)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native.trace,[...prefix,...suffix])
      const port={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());){
        steps.push(step)
        if(step.after.intrinsicDependency.queue.length)assert.throws(()=>machine.result(),/still has queued/)
      }
      const result=machine.result(),all=steps.flatMap(s=>s.signals)
      assert.equal(steps.length,8)
      const regions=['body','inner-cleanup','outer-cleanup','body','inner-cleanup','outer-cleanup']
      const owners=regions.map((region,i)=>({module:entry,site:shape.loopIndex,occurrence:i+1,bodySite:shape.bodySite,
        phase:region==='body'?'body':'cleanup',region}))
      assert.deepEqual(steps.flatMap(s=>s.after.ownedSuspension?[s.after.ownedSuspension]:[]),owners)
      assert.deepEqual(steps.slice(0,6).map(s=>s.after.ownedLoop.index),[1,1,1,2,2,2])
      assert.deepEqual(steps.slice(0,6).map(s=>s.after.ownedLoop.cleanup?.pending.kind),
        [undefined,'continue','continue',undefined,innerValue===undefined?'break':'throw',outerValue===undefined?'break':'throw'])
      assert.deepEqual(steps.slice(4,6).map(s=>s.after.ownedLoop.cleanup.pending.value),[innerValue,outerValue])
      assert.deepEqual(all.filter(s=>s.kind==='resume-owned-module'),
        owners.map((o,i)=>({kind:'resume-owned-module',...o,fulfilled:i<3||i===3&&innerValue===undefined||
          i===4&&outerValue!==77||i===5&&reason!==99})))
      assert.deepEqual(all.filter(s=>s.kind==='owned-loop-finally').map(s=>s.region),regions.filter(r=>r!=='body'))
      assert.deepEqual(all.filter(s=>s.kind==='owned-for-of-next').map(s=>[s.index,s.value.value]),[[0,5],[1,9]])
      assert.equal(all.filter(s=>s.kind==='owned-array-allocation').length,1)
      if(origin){
        const thrown=all.find(s=>s.kind==='owned-loop-propagate-rejection')
        assert.equal(thrown.origin.region,origin)
        assert.equal(thrown.origin.occurrence,origin==='body'?4:origin==='inner-cleanup'?5:6)
        assert.equal(thrown.value,reason)
      }
      assert.deepEqual(result.trace.map(([,v])=>v),native.trace.filter(v=>typeof v==='number'))
      assert.equal(result.output?.value,native.output)
      assert.equal(result.rejection,reason)
      assert.equal(result.rejection,native.reason)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-array-double-finally')).run({descriptor,envelope},port),result)
      const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
      assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
      const index=5
      for(const forged of [{region:'inner-cleanup'},{occurrence:5}]){
        const altered=structuredClone(replay)
        Object.assign(altered.prefix[index].after.ownedSuspension,forged)
        assert.throws(()=>replayLinkedModulePrefix(envelope,altered,port),/mismatch/i)
      }
      const wrong=structuredClone(envelope)
      wrong.modules[0].steps[shape.loopIndex][5]--
      assert.throws(()=>createLinkedModuleStepper(wrong),/Invalid linked bounded owned async/)
      assert.throws(()=>compile(code.replace('observe(73);','await Promise.resolve(73);')), /Invalid bounded owned async/)
    }
  }finally{globalThis.fetch=saved}
})

test('a lexical loop catch binds the rejected numeric reason before owned awaited finally',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/array-for-of-catch-finally/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'array-for-of-resume'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-array-catch-finally')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    const prefix=[5,'pulse-1',60,70,'pulse-2',71,9,'pulse-3']
    for(const [fixture,suffix,bound,reason,origin,count] of [
      ['success',[60,70,'pulse-4',71,9],undefined,undefined,undefined,2],
      ['continue',[42,70,'pulse-4',71,99,60,70,71,9],42,undefined,undefined,3],
      ['rethrow',[43,70,'pulse-4',71],43,44,'catch',2],
      ['cleanup-reject',[43,70,'pulse-4'],43,99,'outer-cleanup',2],
    ]){
      const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
      assert.equal(ts.version,'5.9.3')
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      let js
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
      assert.equal(js,code)
      const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope),shape=descriptor.ownedComposition
      assert.equal(descriptor.capability,'portable-linked-module-owned-array-continuation/7')
      assert.equal(descriptor.awaits,2)
      assert.equal(shape.reactionLimit,shape.arrayLength*2)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native.trace,[...prefix,...suffix])
      const port={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());){
        steps.push(step)
        if(step.after.intrinsicDependency.queue.length)assert.throws(()=>machine.result(),/still has queued/)
      }
      const result=machine.result(),all=steps.flatMap(s=>s.signals)
      assert.equal(steps.length,count*2+2)
      const owners=Array.from({length:count*2},(_,i)=>{
        const body=i%2===0
        return {module:entry,site:shape.loopIndex,occurrence:i+1,bodySite:body?shape.bodySite:shape.cleanupSite,
          phase:body?'body':'cleanup',region:body?'body':'outer-cleanup'}
      })
      assert.deepEqual(steps.flatMap(s=>s.after.ownedSuspension?[s.after.ownedSuspension]:[]),owners)
      assert.deepEqual(all.filter(s=>s.kind==='owned-loop-catch').map(s=>[s.index,s.value,s.origin.region,s.origin.occurrence]),
        bound===undefined?[]:[[1,bound,'body',3]])
      const pending=steps[3].after.ownedLoop.cleanup.pending
      assert.equal(pending.kind,fixture==='success'?'break':fixture==='continue'?'continue':'throw')
      if(bound===43)assert.deepEqual(pending,{kind:'throw',value:44,origin:{pc:shape.loopIndex,occurrence:3,phase:'catch',region:'catch',bodySite:2}})
      assert.deepEqual(all.filter(s=>s.kind==='owned-for-of-next').map(s=>s.value.value),count===3?[5,9,99]:[5,9])
      assert.deepEqual(all.filter(s=>s.kind==='owned-record-write').map(s=>[s.cell,s.key,s.value.value]),[[shape.array,'1',9]])
      if(origin){
        const thrown=all.find(s=>s.kind==='owned-loop-propagate-rejection')
        assert.deepEqual([thrown.origin.region,thrown.value],[origin,reason])
      }
      assert.deepEqual(result.trace.map(([,v])=>v),native.trace.filter(v=>typeof v==='number'))
      assert.equal(result.output?.value,native.output)
      assert.equal(result.rejection,reason)
      assert.equal(result.rejection,native.reason)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-array-catch-finally')).run({descriptor,envelope},port),result)
      const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
      assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
      replay.prefix[3].after.ownedLoop.cleanup.pending.kind='return'
      assert.throws(()=>replayLinkedModulePrefix(envelope,replay,port),/mismatch/i)
      const forged=structuredClone(envelope)
      forged.modules[0].steps[shape.loopIndex][4].push(['observe',['catch-value']])
      assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked bounded owned async/)
      const awaitedCatch=compile(code.replace('observe(reason);','await Promise.resolve(88);'))
      assert.equal(awaitedCatch.format,'portable-linked-module-owned-array-continuation/8')
      awaitedCatch.format=envelope.format
      assert.throws(()=>createLinkedModuleStepper(awaitedCatch),/Invalid linked bounded owned async/)
    }
  }finally{globalThis.fetch=saved}
})

test('awaited lexical catch retains its bound reason and cannot catch its own rejection',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/array-for-of-await-catch/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'array-for-of-resume'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-array-await-catch')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    const prefix=[5,'pulse-1',60,70,'pulse-2',71,9,'pulse-3']
    for(const [fixture,suffix,bound,reason,originSite] of [
      ['success',[60,70,'pulse-4',71,9],undefined,undefined,undefined],
      ['continue',[42,'pulse-4',42,70,'pulse-5',71,99,60,70,71,9],42,undefined,undefined],
      ['rethrow',[43,'pulse-4',43,70,'pulse-5',71],43,43,4],
      ['catch-reject',[43,'pulse-4',70,'pulse-5',71],43,77,1],
    ]){
      const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
      assert.equal(ts.version,'5.9.3')
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      let js
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
      assert.equal(js,code)
      const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope),shape=descriptor.ownedComposition
      assert.equal(descriptor.capability,'portable-linked-module-owned-array-continuation/8')
      assert.equal(descriptor.awaits,3)
      assert.equal(shape.reactionLimit,shape.arrayLength*3)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native.trace,[...prefix,...suffix])
      const port={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());){
        steps.push(step)
        if(step.after.intrinsicDependency.queue.length)assert.throws(()=>machine.result(),/still has queued/)
      }
      const result=machine.result(),all=steps.flatMap(s=>s.signals)
      const regions=['body','outer-cleanup','body',...(bound===undefined?[]:['catch']),'outer-cleanup',
        ...(fixture==='continue'?['body','outer-cleanup']:[])]
      assert.equal(steps.length,regions.length+2)
      assert.deepEqual(steps.flatMap(s=>s.after.ownedSuspension?[s.after.ownedSuspension]:[]),
        regions.map((region,i)=>({module:entry,site:shape.loopIndex,occurrence:i+1,
          bodySite:region==='body'?shape.bodySite:region==='catch'?shape.catchSite:shape.cleanupSite,
          phase:region==='outer-cleanup'?'cleanup':region,region})))
      assert.deepEqual(all.filter(s=>s.kind==='owned-loop-catch').map(s=>[s.index,s.value,s.origin.region,s.origin.occurrence]),
        bound===undefined?[]:[[1,bound,'body',3]])
      if(bound!==undefined){
        assert.equal(steps[3].after.ownedLoop.index,2)
        assert.deepEqual(steps[3].after.ownedLoop.catcher,{pc:shape.catchSite+1,bound,
          origin:{pc:shape.loopIndex,occurrence:3,phase:'body',region:'body',bodySite:shape.bodySite}})
        assert.equal(steps[4].after.ownedLoop.index,2)
        assert.equal(steps[4].after.ownedLoop.catcher,undefined)
        const pending=steps[4].after.ownedLoop.cleanup.pending
        assert.deepEqual(pending,reason===undefined?{kind:'continue'}:{
          kind:'throw',value:reason,origin:{pc:shape.loopIndex,occurrence:4,phase:'catch',region:'catch',bodySite:originSite}})
      }
      assert.deepEqual(all.filter(s=>s.kind==='owned-for-of-next').map(s=>s.value.value),fixture==='continue'?[5,9,99]:[5,9])
      assert.deepEqual(result.trace.map(([,v])=>v),native.trace.filter(v=>typeof v==='number'))
      assert.equal(result.output?.value,native.output)
      assert.equal(result.rejection,reason)
      assert.equal(result.rejection,native.reason)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-array-await-catch')).run({descriptor,envelope},port),result)
      const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
      assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
      if(bound!==undefined){
        replay.prefix[3].after.ownedLoop.catcher.bound=77
        assert.throws(()=>replayLinkedModulePrefix(envelope,replay,port),/mismatch/i)
      }
      const forged=structuredClone(envelope)
      forged.modules[0].steps[shape.loopIndex][5]--
      assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked bounded owned async/)
      assert.throws(()=>compile(code.replace('observe(reason);','await Promise.resolve(88);')), /Invalid bounded owned async/)
    }
  }finally{globalThis.fetch=saved}
})

test('a private custom IteratorRecord closes after the owned body awaits with native throw precedence',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/custom-iterator-resume/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'owned-iterator-resume'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/resumable-custom-iterator')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const [fixture,timeline,methods,reason,origin,writes] of [
      ['break',[10,1,'pulse-1',11,2,'pulse-2',90,2],['open','next','next','return'],undefined,undefined,[1,2]],
      ['break-throw',[10,1,'pulse-1',11,2,'pulse-2',90],['open','next','next','return'],99,'return',[1,2]],
      ['pending-throw',[10,1,'pulse-1',11,2,'pulse-2',90],['open','next','next','return'],42,'body',[1]],
      ['exhaust',[10,1,'pulse-1',11,2,'pulse-2',12,3,'pulse-3',13,3],['open','next','next','next','next'],undefined,undefined,[1,2,3]],
      ['next-throw',[10,1,'pulse-1',11],['open','next','next'],88,'next',[1]],
    ]){
      const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
      assert.equal(ts.version,'5.9.3')
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      let js
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
      assert.equal(js,code)
      const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope),shape=descriptor.ownedComposition
      assert.equal(descriptor.capability,'portable-linked-module-owned-custom-iterator-continuation/1')
      assert.equal(descriptor.awaits,1)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native.trace,timeline)
      const port={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());){
        steps.push(step)
        if(step.after.intrinsicDependency.queue.length)assert.throws(()=>machine.result(),/still has queued/)
      }
      const result=machine.result(),all=steps.flatMap(s=>s.signals)
      assert.deepEqual(all.filter(s=>s.kind==='owned-iterator-call').map(s=>s.method),methods)
      assert.deepEqual(all.filter(s=>s.kind==='write').map(s=>s.value.value),writes)
      const yieldCount=fixture==='pending-throw'?2:writes.length
      assert.deepEqual(steps.flatMap(s=>s.after.ownedSuspension?[s.after.ownedSuspension]:[]),Array.from({length:yieldCount},(_,i)=>({
        module:entry,site:shape.loopIndex,occurrence:i+1,bodySite:shape.bodySite,phase:'body',region:'body',
      })))
      assert.deepEqual(steps.flatMap(s=>s.after.ownedLoop?[s.after.ownedLoop.index]:[]),Array.from({length:yieldCount},(_,i)=>i+1))
      const close=all.find(s=>s.kind==='owned-iterator-close')
      if(methods.includes('return')){
        assert.equal(close.pending,fixture==='pending-throw'?'throw':'break')
        assert.equal(close.selected,reason===undefined?'break':'throw')
        assert.equal(close.value,reason)
        assert.ok(all.indexOf(close)>all.findLastIndex(s=>s.kind==='resume-owned-module'))
      }else assert.equal(close,undefined)
      if(origin){
        const thrown=all.find(s=>s.kind==='owned-loop-propagate-rejection')
        assert.deepEqual([thrown.origin.region??thrown.origin.phase,thrown.value],[origin,reason])
      }
      assert.deepEqual(result.trace.map(([,v])=>v),native.trace.filter(v=>typeof v==='number'))
      assert.equal(result.output?.value,native.output)
      assert.equal(result.rejection,reason)
      assert.equal(result.rejection,native.reason)
      assert.equal(steps.at(-1).after.cells.find(c=>c.id===shape.output).contents.value,native.latest)
      assert.deepEqual(await RPC(http('https://fixture.invalid/resumable-custom-iterator')).run({descriptor,envelope},port),result)
      const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
      assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
      replay.prefix[0].after.ownedLoop.index++
      assert.throws(()=>replayLinkedModulePrefix(envelope,replay,port),/mismatch/i)
      const forged=structuredClone(envelope)
      forged.modules[0].steps[shape.loopIndex][3]=3
      assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked bounded resumable owned iterator/)
      if(fixture==='exhaust')assert.throws(()=>compile(code.replace('n === 3','n === 9')), /Invalid bounded resumable owned iterator/)
    }
  }finally{globalThis.fetch=saved}
})

test('authored async IteratorRecord splits private method and consumer reactions and awaits early close',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/custom-async-iterator/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'owned-async-iterator'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-custom-async-iterator')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    const prior=[10,80,20,81,1,11,82,21,83,2]
    for(const [fixture,timeline,methods,reason,origin] of [
      ['break',[...prior,90,84,91,85,2],['open','next','next','return'],undefined,undefined],
      ['break-reject',[...prior,90,84,85],['open','next','next','return'],99,'return'],
      ['body-throw',[...prior,90,84,85],['open','next','next','return'],42,'owned-for-of'],
      ['next-reject',[10,80,81,82,83,84,85],['open','next'],88,'next'],
      ['exhaust',[...prior,12,84,22,85,3,13,23,3],['open','next','next','next','next'],undefined,undefined],
    ]){
      const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
      assert.equal(ts.version,'5.9.3')
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      let js
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
      assert.equal(js,code)
      const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope),shape=descriptor.ownedComposition
      assert.equal(descriptor.capability,'portable-linked-module-owned-async-iterator/1')
      assert.equal(descriptor.reactions,'split')
      assert.equal(descriptor.awaits,2)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native.trace,timeline)
      assert.deepEqual(native.methods,methods)
      const port={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());){
        steps.push(step)
        if(step.after.asyncIterator)assert.throws(()=>machine.result(),/still has queued/)
      }
      const result=machine.result(),all=steps.flatMap(s=>s.signals)
      assert.deepEqual(all.filter(s=>s.kind==='owned-async-iterator-call').map(s=>s.method),methods)
      assert.deepEqual(all.filter(s=>s.kind==='owned-async-iterator-turn').map(s=>[s.requestId,s.method,s.phase]),
        methods.slice(1).flatMap((method,i)=>[[i+1,method,'method-await'],[i+1,method,'consumer']]))
      assert.deepEqual(result.trace.map(([,v])=>v),native.trace)
      assert.equal(result.output?.value,native.output)
      assert.equal(result.rejection,reason)
      assert.equal(result.rejection,native.reason)
      assert.equal(steps.at(-1).after.cells.find(c=>c.id===shape.output).contents.value,native.latest)
      if(origin){
        const error=all.find(s=>s.kind==='owned-async-iterator-throw')?.completion
        assert.deepEqual([error.origin.phase??error.origin.kind,error.value],[origin,reason])
      }
      if(methods.includes('return')){
        const held=steps.find(s=>s.after.asyncIterator?.method==='return'&&s.after.asyncIterator.phase==='method-await')
        assert.equal(held.after.asyncIterator.pending.kind,fixture==='body-throw'?'throw':'break')
        assert.ok(all.findIndex(s=>s.kind==='owned-async-iterator-close')>
          all.findIndex(s=>s.kind==='owned-async-iterator-turn'&&s.method==='return'&&s.phase==='consumer'))
      }
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-custom-async-iterator')).run({descriptor,envelope},port),result)
      const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
      assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
      replay.prefix[0].after.asyncIterator.requestId++
      assert.throws(()=>replayLinkedModulePrefix(envelope,replay,port),/mismatch/i)
      const forged=structuredClone(envelope)
      const iterator=forged.modules[0].steps.find(s=>s[0]==='owned-async-iterator-def')[2]
      iterator[1]=iterator[1].filter(([op])=>op!=='intrinsic-await')
      assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked bounded owned async iterator/)
    }
  }finally{globalThis.fetch=saved}
})

test('Async-from-Sync unwraps intrinsic iterator values and closes on admitted value rejection',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/custom-async-from-sync/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'owned-async-from-sync'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-async-from-sync')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    const prefix=[10,80,81,1,11,82]
    for(const [fixture,suffix,reason,origin] of [
      ['break',[83,2,90,84,85,2],undefined,undefined],
      ['value-reject',[90,83,84,85],42,'next-value'],
      ['return-reject',[83,2,90,84,85],77,'return-value'],
      ['body-throw',[83,2,90,84,85],43,'owned-for-of'],
      ['exhaust',[83,2,12,84,85,3,13,3],undefined,undefined],
    ]){
      const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
      assert.equal(ts.version,'5.9.3')
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      let js
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
      assert.equal(js,code)
      const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope),shape=descriptor.ownedComposition
      assert.equal(descriptor.capability,'portable-linked-module-owned-async-iterator/2')
      assert.equal(descriptor.family,'owned-async-from-sync')
      assert.equal(shape.methodAwaits,0)
      assert.equal(shape.adapterUnwrapPaths,2)
      const probe=[fileURLToPath(new URL('native.mjs',base)),fixture],opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',...probe],opts))
      assert.deepEqual(JSON.parse(execFileSync('bun',probe,opts)),native)
      assert.deepEqual(native.trace,[...prefix,...suffix])
      const port={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());){
        steps.push(step)
        if(step.after.asyncIterator)assert.throws(()=>machine.result(),/still has queued/)
      }
      const result=machine.result(),all=steps.flatMap(s=>s.signals)
      assert.deepEqual(all.filter(s=>s.kind==='owned-async-iterator-call').map(s=>s.method),native.methods)
      const consumed=fixture==='value-reject'?['next','next']:native.methods.slice(1)
      assert.deepEqual(all.filter(s=>s.kind==='owned-async-iterator-turn').map(s=>[s.requestId,s.method,s.phase]),
        consumed.flatMap((method,i)=>[[i+1,method,'unwrap'],[i+1,method,'consumer']]))
      assert.deepEqual(all.filter(s=>s.kind==='owned-async-from-sync-value-close').map(s=>s.value),fixture==='value-reject'?[42]:[])
      assert.equal(all.filter(s=>s.kind==='owned-async-iterator-close').length,['break','return-reject','body-throw'].includes(fixture)?1:0)
      assert.deepEqual(result.trace.map(([,v])=>v),native.trace)
      assert.equal(result.output?.value,native.output)
      assert.equal(result.rejection,reason)
      assert.equal(result.rejection,native.reason)
      assert.equal(steps.at(-1).after.cells.find(c=>c.id===shape.output).contents.value,native.latest)
      if(origin){
        const error=all.find(s=>s.kind==='owned-async-iterator-throw')?.completion
        assert.deepEqual([error.origin.phase??error.origin.kind,error.value],[origin,reason])
      }
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-async-from-sync')).run({descriptor,envelope},port),result)
      const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
      assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
      replay.prefix[0].after.asyncIterator.phase='consumer'
      assert.throws(()=>replayLinkedModulePrefix(envelope,replay,port),/mismatch/i)
      assert.throws(()=>compile(code.replace(/if \(n === 3\)\s+return \{ done: true \};/,'if (n === 3) throw 41;')), /Unsupported owned IteratorRecord|Invalid bounded owned async iterator/)
      if(fixture==='value-reject'){
        assert.throws(()=>compile(code.replace('return { value: Promise.resolve(22) };','throw 99;')), /Unsupported owned IteratorRecord|Invalid bounded owned async iterator/)
        assert.throws(()=>compile(code.replace('Promise.resolve(22)','Promise.reject(99)')), /Unsupported owned IteratorRecord|Invalid bounded owned async iterator/)
      }
    }
  }finally{globalThis.fetch=saved}
})

test('awaited loop catch retains one private authored Error identity instead of matching equal descriptors',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/array-loop-owned-error/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'owned-error-catch'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-error-catch')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    const prefix=[5,'pulse-1',70,'pulse-2',71,8,'pulse-3']
    for(const [fixture,suffix,selected] of [
      ['primary',[7,'pulse-4','TypeError',61,70,'pulse-5',71],'first'],
      ['other',[7,'pulse-4','TypeError',62,70,'pulse-5',71],'second'],
      ['cleanup-reject',[7,'pulse-4','TypeError',61,70,'pulse-5'],'first'],
      ['success',[70,'pulse-4',71,99,'pulse-5',70,71,8],undefined],
    ]){
      const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
      assert.equal(ts.version,'5.9.3')
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      let js
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
      assert.equal(js,code)
      const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope),shape=descriptor.ownedComposition
      assert.equal(descriptor.capability,'portable-linked-module-owned-array-continuation/9')
      assert.deepEqual(shape.ownedErrorCells,[entry+':first',entry+':second'])
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native.trace,[...prefix,...suffix])
      const port={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());){
        steps.push(step)
        if(step.after.intrinsicDependency.queue.length)assert.throws(()=>machine.result(),/still has queued/)
      }
      const result=machine.result(),all=steps.flatMap(s=>s.signals),publicError={kind:'owned-error',name:'TypeError',cause:7}
      const identities=shape.ownedErrorCells.map(id=>steps[0].after.cells.find(c=>c.id===id).contents)
      assert.deepEqual(identities,shape.ownedErrorCells.map(identity=>({...publicError,identity})))
      assert.deepEqual(result.trace.map(([,v])=>v),native.trace.filter(v=>typeof v!=='string'||!v.startsWith('pulse-')))
      assert.equal(result.output?.value,native.output)
      assert.deepEqual(result.rejection,native.rejection)
      if(selected){
        const identity={...publicError,identity:entry+':'+selected}
        assert.deepEqual(all.filter(s=>s.kind==='owned-loop-catch').map(s=>s.value),[identity])
        const waiting=steps.find(s=>s.after.ownedLoop?.catcher)
        assert.deepEqual(waiting.after.ownedLoop.catcher.bound,identity)
        assert.equal(waiting.after.ownedLoop.catcher.origin.region,'body')
        const cleanup=steps.find(s=>s.after.ownedLoop?.cleanup?.pending.kind==='throw')
        assert.deepEqual(cleanup.after.ownedLoop.cleanup.pending.value,identity)
        const propagated=all.find(s=>s.kind==='owned-loop-propagate-rejection')
        if(fixture==='cleanup-reject')assert.deepEqual([propagated.origin.region,propagated.value],['outer-cleanup',99])
        else assert.deepEqual([propagated.origin.region,propagated.value],['catch',{...publicError,identity:entry+':'+native.identity}])
      }else assert.equal(all.some(s=>s.kind==='owned-loop-catch'),false)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-error-catch')).run({descriptor,envelope},port),result)
      const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
      assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
      if(selected){
        replay.prefix.find(s=>s.after.ownedLoop?.catcher).after.ownedLoop.catcher.bound.identity=entry+(selected==='first'?':second':':first')
        assert.throws(()=>replayLinkedModulePrefix(envelope,replay,port),/mismatch/i)
      }
      assert.throws(()=>compile(code.replace('observe(reason.name);','observe(reason.stack);')), /Invalid bounded owned async/)
      assert.throws(()=>compile(code.replace('observe(reason.name);','observe(reason);')), /Invalid bounded owned async/)
      assert.throws(()=>compile(code.replace(/Promise.reject\((first|second)\)/,'Promise.reject(42)')), /Invalid bounded owned async/)
      assert.throws(()=>createLinkedModuleStepper(envelope,{exportRead:{module:entry,export:'first',cell:entry+':first',type:'number'}}),/export/i)
    }
  }finally{globalThis.fetch=saved}
})

test('one awaited catch carries present falsy primitive payloads and owned Error identities without conflation',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/array-loop-mixed-completion/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'owned-mixed-catch'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-mixed-catch')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const [kind,primitive] of [['undefined',{kind:'undefined'}],['null',null],['false',false],['zero',0]]){
      for(const mode of ['mixed','terminal']){
        const fixture=kind+'-'+mode
        const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
        const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
          module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
          isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
        const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
        assert.equal(ts.version,'5.9.3')
        assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
        let js
        assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
        assert.equal(js,code)
        const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope),shape=descriptor.ownedComposition
        assert.equal(descriptor.capability,'portable-linked-module-owned-array-continuation/10')
        assert.equal(shape.mixedCompletion,true)
        const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
          {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
        const prefix=[5,'pulse-1',60,'pulse-2',61,70,'pulse-3',71]
        assert.deepEqual(native.trace,mode==='mixed'?[...prefix,8,'pulse-4',60,'pulse-5',62,70,'pulse-6',71]:prefix)
        assert.deepEqual(native.caught,mode==='mixed'?[primitive,'error:first']:[primitive])
        const port={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
        const machine=createLinkedModuleStepper(envelope,port),steps=[]
        for(let step;(step=machine.step());){
          steps.push(step)
          if(step.after.intrinsicDependency.queue.length)assert.throws(()=>machine.result(),/still has queued/)
        }
        const result=machine.result(),all=steps.flatMap(s=>s.signals)
        const error={kind:'owned-error',name:'TypeError',cause:7,identity:entry+':first'}
        const bindingValues=mode==='mixed'?[primitive,error]:[primitive]
        assert.deepEqual(all.filter(s=>s.kind==='owned-loop-catch').map(s=>s.value),bindingValues)
        assert.deepEqual(steps.filter(s=>s.after.ownedLoop?.catcher).map(s=>s.after.ownedLoop.catcher.bound),bindingValues)
        assert.deepEqual(all.filter(s=>s.kind==='owned-for-of-next').map(s=>s.value.value),mode==='mixed'?[5,8]:[5])
        assert.deepEqual(result.trace.map(([,v])=>v),native.trace.filter(v=>typeof v==='number'))
        assert.equal(result.output,undefined)
        assert.equal(result.status,'SourceThrow')
        assert.deepEqual(result.rejection,native.rejection)
        assert.equal(Object.hasOwn(result,'rejection'),true)
        const thrown=all.find(s=>s.kind==='owned-loop-propagate-rejection')
        assert.deepEqual([thrown.origin.region,thrown.value],['catch',mode==='mixed'?error:primitive])
        assert.deepEqual(await RPC(http('https://fixture.invalid/owned-mixed-catch')).run({descriptor,envelope},port),result)
        const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
        assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
        delete replay.prefix.find(s=>s.after.ownedLoop?.catcher).after.ownedLoop.catcher.bound
        assert.throws(()=>replayLinkedModulePrefix(envelope,replay,port),/mismatch/i)
        const forged=structuredClone(envelope)
        const [, ,body]=forged.modules[0].steps[shape.loopIndex]
        body[shape.bodySite][1][2][1]=['completion-primitive','undefined',null]
        assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked bounded owned async/)
        assert.throws(()=>compile(code.replace('observe(60);','observe(reason);')), /Invalid bounded owned async/)
      }
    }
  }finally{globalThis.fetch=saved}
})

test('ground Scalar/4 tag preserves negative zero through awaited catch and strict vs SameValue',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/array-loop-exact-completion/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'owned-exact-catch'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-exact-catch')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    const tag={kind:'number-special',value:'negative-zero'},publicError={kind:'owned-error',name:'TypeError',cause:7}
    for(const [fixture,expected,decisive] of [['negative',tag,62],['positive',0,63],['mixed',publicError,62]]){
      const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
      assert.equal(ts.version,'5.9.3')
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      let js
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
      assert.equal(js,code)
      const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope),shape=descriptor.ownedComposition
      assert.equal(descriptor.capability,'portable-linked-module-owned-array-continuation/11')
      assert.equal(shape.exactCompletion,true)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const prefix=[5,'pulse-1','pulse-2',61,decisive,70,'pulse-3',71]
      assert.deepEqual(native.trace,fixture==='mixed'?[...prefix,8,'pulse-4','pulse-5',70,'pulse-6',71]:prefix)
      assert.deepEqual(native.rejection,expected)
      const port={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());){
        steps.push(step)
        if(step.after.intrinsicDependency.queue.length)assert.throws(()=>machine.result(),/still has queued/)
      }
      const result=machine.result(),all=steps.flatMap(s=>s.signals)
      const inspected=fixture==='mixed'?[tag,{...publicError,identity:entry+':first'}]:native.caught
      assert.deepEqual(all.filter(s=>s.kind==='owned-loop-catch').map(s=>s.value),inspected)
      assert.deepEqual(steps.filter(s=>s.after.ownedLoop?.catcher).map(s=>s.after.ownedLoop.catcher.bound),inspected)
      assert.deepEqual(result.trace.map(([,v])=>v),native.trace.filter(v=>typeof v==='number'))
      assert.equal(result.output,undefined)
      assert.deepEqual(result.rejection,expected)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-exact-catch')).run({descriptor,envelope},port),result)
      const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
      assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
      replay.prefix.find(s=>s.after.ownedLoop?.catcher).after.ownedLoop.catcher.bound=fixture==='positive'?tag:0
      assert.throws(()=>replayLinkedModulePrefix(envelope,replay,port),/mismatch/i)
      if(fixture!=='positive'){
        const forged=structuredClone(envelope),body=forged.modules[0].steps[shape.loopIndex][2]
        body[shape.bodySite][1][2][1]=['completion-primitive','number',-0]
        assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked bounded owned async/)
      }
      assert.throws(()=>compile(code.replace('const rows =','const Object = 0; const rows =')), /Invalid bounded owned async/)
    }
  }finally{globalThis.fetch=saved}
})

test('ground Scalar/4 tag preserves non-finite Number values through awaited catch and strict vs SameValue',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/array-loop-special-completion/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'owned-special-catch'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-special-catch')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    const numberTag=value=>({kind:'number-special',value}),tag=numberTag('nan'),publicError={kind:'owned-error',name:'TypeError',cause:7}
    for(const [fixture,expected] of [['nan',tag],['positive-infinity',numberTag('positive-infinity')],['negative-infinity',numberTag('negative-infinity')],['mixed',publicError]]){
      const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
      assert.equal(ts.version,'5.9.3')
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      let js
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
      assert.equal(js,code)
      const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope),shape=descriptor.ownedComposition
      assert.equal(descriptor.capability,'portable-linked-module-owned-array-continuation/12')
      assert.equal(shape.exactCompletion,'special')
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const prefix=[5,'pulse-1','pulse-2',...(fixture.includes('infinity')?[61]:[]),62,70,'pulse-3',71]
      assert.deepEqual(native.trace,fixture==='mixed'?[...prefix,8,'pulse-4','pulse-5',61,70,'pulse-6',71]:prefix)
      assert.deepEqual(native.rejection,expected)
      const port={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());){
        steps.push(step)
        if(step.after.intrinsicDependency.queue.length)assert.throws(()=>machine.result(),/still has queued/)
      }
      const result=machine.result(),all=steps.flatMap(s=>s.signals)
      const catches=all.filter(s=>s.kind==='owned-loop-catch')
      assert.deepEqual(catches.map(s=>[s.origin.region,s.origin.occurrence]),fixture==='mixed'?[['body',1],['body',4]]:[['body',1]])
      const inspected=fixture==='mixed'?[tag,{...publicError,identity:entry+':first'}]:native.caught
      assert.deepEqual(catches.map(s=>s.value),inspected)
      assert.deepEqual(steps.filter(s=>s.after.ownedLoop?.catcher).map(s=>s.after.ownedLoop.catcher.bound),inspected)
      assert.deepEqual(result.trace.map(([,v])=>v),native.trace.filter(v=>typeof v==='number'))
      assert.equal(result.output,undefined)
      assert.deepEqual(result.rejection,expected)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-special-catch')).run({descriptor,envelope},port),result)
      const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
      assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
      replay.prefix.find(s=>s.after.ownedLoop?.catcher).after.ownedLoop.catcher.bound=0
      assert.throws(()=>replayLinkedModulePrefix(envelope,replay,port),/mismatch/i)
      {
        const forged=structuredClone(envelope),body=forged.modules[0].steps[shape.loopIndex][2]
        body[shape.bodySite][1][2][1]=['completion-primitive','number',Infinity]
        assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked bounded owned async/)
      }
      const downgraded=structuredClone(envelope)
      downgraded.format='portable-linked-module-owned-array-continuation/11'
      downgraded.modules[0].steps[shape.loopIndex][8]='exact-completion'
      assert.throws(()=>createLinkedModuleStepper(downgraded),/Invalid linked bounded owned async/)
      assert.throws(()=>compile(code.replace('const rows =','const NaN = 0; const rows =')), /Invalid bounded owned async/)
      assert.throws(()=>compile(code.replace('const rows =','const Infinity = 0; const rows =')), /Invalid bounded owned async/)
    }
  }finally{globalThis.fetch=saved}
})

test('ground Scalar/4 BigInt and exact string throws survive awaited lexical catch',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/array-loop-ground-completion/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'owned-ground-catch'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-ground-catch')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    const bigint=value=>({kind:'bigint',value})
    for(const [fixture,expected] of [['bigint',bigint('9007199254740993')],['bigint-cross',bigint('7')],['string-cross','7'],['unicode','é😀'],['specifier','../fixture.mjs']]){
      const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
      assert.equal(ts.version,'5.9.3')
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      let js
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
      assert.equal(js,code)
      const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope),shape=descriptor.ownedComposition
      assert.equal(descriptor.capability,'portable-linked-module-owned-array-continuation/13')
      assert.equal(shape.exactCompletion,'ground')
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native.trace,[5,'pulse-1','pulse-2',61,62,70,'pulse-3',71])
      assert.deepEqual(native.rejection,expected)
      const port={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());){
        steps.push(step)
        if(step.after.intrinsicDependency.queue.length)assert.throws(()=>machine.result(),/still has queued/)
      }
      const result=machine.result(),all=steps.flatMap(s=>s.signals)
      const catches=all.filter(s=>s.kind==='owned-loop-catch')
      assert.deepEqual(catches.map(s=>[s.origin.region,s.origin.occurrence]),[['body',1]])
      const inspected=native.caught
      assert.deepEqual(catches.map(s=>s.value),inspected)
      assert.deepEqual(steps.filter(s=>s.after.ownedLoop?.catcher).map(s=>s.after.ownedLoop.catcher.bound),inspected)
      assert.deepEqual(result.trace.map(([,v])=>v),native.trace.filter(v=>typeof v==='number'))
      assert.equal(result.output,undefined)
      assert.deepEqual(result.rejection,expected)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-ground-catch')).run({descriptor,envelope},port),result)
      const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
      assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
      replay.prefix.find(s=>s.after.ownedLoop?.catcher).after.ownedLoop.catcher.bound=0
      assert.throws(()=>replayLinkedModulePrefix(envelope,replay,port),/mismatch/i)
      {
        const forged=structuredClone(envelope),body=forged.modules[0].steps[shape.loopIndex][2]
        body[shape.bodySite][1][2][1]=fixture.startsWith('bigint')?['completion-primitive','bigint',{kind:'bigint',value:'07'}]:['completion-primitive','string','\uD800']
        assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked bounded owned async/)
      }
      const downgraded=structuredClone(envelope)
      downgraded.format='portable-linked-module-owned-array-continuation/12'
      downgraded.modules[0].steps[shape.loopIndex][8]='special-completion'
      assert.throws(()=>createLinkedModuleStepper(downgraded),/Invalid linked bounded owned async/)
      assert.throws(()=>compile(code.replace(/Promise[.]reject[(][^)]*?[)]/, "Promise.reject('\\uD800')")), /Invalid bounded owned async|Unsupported primitive/)
      assert.throws(()=>compile(code.replace(/Promise[.]reject[(][^)]*?[)]/, 'Promise.reject(0xffn)')), /Invalid bounded owned async/)
    }
  }finally{globalThis.fetch=saved}
})

test('owned record abrupt completion preserves private heap identity and a live own field across await',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/array-loop-object-completion/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'owned-record-catch'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-record-catch')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    const opaque={kind:'opaque-owned-record'}
    for(const fixture of ['first','second']){
      const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
      assert.equal(ts.version,'5.9.3')
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      let js
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
      assert.equal(js,code)
      const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope),shape=descriptor.ownedComposition
      assert.equal(descriptor.capability,'portable-linked-module-owned-array-continuation/14')
      assert.deepEqual(shape.ownedRecordCompletionCells,[entry+':first',entry+':second'])
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const prefix=[5,'pulse-1','pulse-2',7,9,70,'pulse-3',71]
      assert.deepEqual(native.trace,fixture==='second'?[...prefix,8,'pulse-4','pulse-5',7,70,'pulse-6',71]:prefix)
      const port={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());){
        steps.push(step)
        if(step.after.intrinsicDependency.queue.length)assert.throws(()=>machine.result(),/still has queued/)
      }
      const result=machine.result(),all=steps.flatMap(s=>s.signals),identified=label=>({...opaque,identity:entry+':'+label})
      assert.deepEqual(all.filter(s=>s.kind==='owned-loop-catch').map(s=>s.value),native.identities.map(identified))
      assert.deepEqual(steps.filter(s=>s.after.ownedLoop?.catcher).map(s=>s.after.ownedLoop.catcher.bound),native.identities.map(identified))
      assert.deepEqual(steps.filter(s=>s.after.ownedLoop?.cleanup?.pending.kind==='throw').map(s=>s.after.ownedLoop.cleanup.pending.value),[identified(native.rethrow)])
      assert.deepEqual(result.trace.map(([,v])=>v),native.trace.filter(v=>typeof v==='number'))
      assert.equal(result.output,undefined)
      assert.deepEqual(result.rejection,opaque)
      assert.deepEqual(all.filter(s=>s.kind==='owned-loop-propagate-rejection').map(s=>s.value),[identified(native.rethrow)])
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-record-catch')).run({descriptor,envelope},port),result)
      const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
      assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
      replay.prefix.find(s=>s.after.ownedLoop?.catcher).after.ownedLoop.catcher.bound=identified('second')
      assert.throws(()=>replayLinkedModulePrefix(envelope,replay,port),/mismatch/i)
      const forged=structuredClone(envelope),body=forged.modules[0].steps[shape.loopIndex][2]
      body[shape.bodySite][1][2][1]=['owned-throw-record-ref',entry+':unknown']
      assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked bounded owned async/)
      assert.throws(()=>compile(code.replace('observe(reason.value);','observe(reason.constructor);')),/Invalid bounded owned async/)
      assert.throws(()=>compile(code.replace('const first =','export const first =')),/Invalid bounded owned async/)
      assert.throws(()=>compile(code.replace('await Promise.resolve(21);','await Promise.resolve(21); observe(reason.value);')),/Invalid bounded owned async/)
    }
  }finally{globalThis.fetch=saved}
})

test('owned Symbol abrupt completion retains same-description-distinct keys through catch and replay',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/array-loop-symbol-completion/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'owned-symbol-catch'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-symbol-catch')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    const opaque={kind:'opaque-owned-symbol'}
    for(const fixture of ['first','second']){
      const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
      assert.equal(ts.version,'5.9.3')
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      let js
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
      assert.equal(js,code)
      const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope),shape=descriptor.ownedComposition
      assert.equal(descriptor.capability,'portable-linked-module-owned-array-continuation/15')
      assert.deepEqual(shape.ownedSymbolCompletionCells,[entry+':first',entry+':second'])
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const prefix=[5,'pulse-1','pulse-2',7,70,'pulse-3',71]
      assert.deepEqual(native.trace,fixture==='second'?[...prefix,8,'pulse-4','pulse-5',9,70,'pulse-6',71]:prefix)
      const port={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());){
        steps.push(step)
        if(step.after.intrinsicDependency.queue.length)assert.throws(()=>machine.result(),/still has queued/)
      }
      const result=machine.result(),all=steps.flatMap(s=>s.signals),identified=label=>({...opaque,identity:entry+':'+label})
      assert.deepEqual(all.filter(s=>s.kind==='owned-loop-catch').map(s=>s.value),native.identities.map(identified))
      assert.deepEqual(steps.filter(s=>s.after.ownedLoop?.catcher).map(s=>s.after.ownedLoop.catcher.bound),native.identities.map(identified))
      assert.deepEqual(steps.filter(s=>s.after.ownedLoop?.cleanup?.pending.kind==='throw').map(s=>s.after.ownedLoop.cleanup.pending.value),[identified(native.rethrow)])
      assert.deepEqual(result.trace.map(([,v])=>v),native.trace.filter(v=>typeof v==='number'))
      assert.equal(result.output,undefined)
      assert.deepEqual(result.rejection,opaque)
      assert.deepEqual(all.filter(s=>s.kind==='owned-loop-propagate-rejection').map(s=>s.value),[identified(native.rethrow)])
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-symbol-catch')).run({descriptor,envelope},port),result)
      const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
      assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
      replay.prefix.find(s=>s.after.ownedLoop?.catcher).after.ownedLoop.catcher.bound=identified('second')
      assert.throws(()=>replayLinkedModulePrefix(envelope,replay,port),/mismatch/i)
      const forged=structuredClone(envelope),body=forged.modules[0].steps[shape.loopIndex][2]
      body[shape.bodySite][1][2][1]=['owned-throw-symbol-ref',entry+':unknown']
      assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked bounded owned async/)
      const foreign=structuredClone(envelope)
      foreign.modules[0].steps.find(op=>op[0]==='owned-loop-symbol-table')[2][0][0]=entry+':missing'
      assert.throws(()=>createLinkedModuleStepper(foreign),/Invalid linked bounded owned async/)
      assert.throws(()=>compile(code.replace("Symbol('equal label')","Symbol.for('equal label')")),/Invalid bounded owned async/)
      assert.throws(()=>compile(code.replace('const first =','export const first =')),/Invalid bounded owned async/)
      assert.throws(()=>compile(code.replace('await Promise.resolve(21);','await Promise.resolve(21); observe(table[reason]);')),/Invalid bounded owned async/)
    }
  }finally{globalThis.fetch=saved}
})

test('mixed owned catch infers reachable primitive, record and Symbol payload domains from actual selectors',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-record/array-loop-union-completion/',import.meta.url),entry='./entry.mjs'
  const compile=code=>lowerLinkedModuleEnvelope(compileStaticGraph({[entry]:code},entry,{ownedRecords:'owned-union-catch'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-union-catch')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const fixture of ['triple','pair']){
      const triple=fixture==='triple'
      const code=readFileSync(new URL(fixture+'/emitted/entry.mjs',base),'utf8')
      const options={strict:true,types:[],lib:['lib.es2022.d.ts'],libReplacement:false,target:ts.ScriptTarget.ES2022,
        module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,verbatimModuleSyntax:true,erasableSyntaxOnly:true,
        isolatedModules:true,sourceMap:true,inlineSources:true,noEmitOnError:true}
      const program=ts.createProgram([fileURLToPath(new URL(fixture+'/typed/entry.mts',base))],options)
      assert.equal(ts.version,'5.9.3')
      assert.deepEqual(ts.getPreEmitDiagnostics(program),[])
      let js
      assert.equal(program.emit(undefined,(file,data)=>{if(file.endsWith('.mjs'))js=data}).emitSkipped,false)
      assert.equal(js,code)
      const envelope=compile(code),descriptor=describeLinkedModuleCapability(envelope),shape=descriptor.ownedComposition
      assert.equal(descriptor.capability,'portable-linked-module-owned-array-continuation/16')
      assert.deepEqual(shape.completionDomains,triple?['number','record','symbol']:['number','record'])
      assert.deepEqual(shape.ownedSymbolCompletionCells,triple?[entry+':first',entry+':second']:undefined)
      assert.deepEqual(shape.ownedRecordCompletionCells,[entry+':record'])
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const prefix=[5,'pulse-1','pulse-2',41,70,'pulse-3',71,8,'pulse-4','pulse-5',17,70,'pulse-6',71]
      assert.deepEqual(native.trace,triple?[...prefix,9,'pulse-7','pulse-8',29,70,'pulse-9',71]:prefix)
      const port={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());){
        steps.push(step)
        if(step.after.intrinsicDependency.queue.length)assert.throws(()=>machine.result(),/still has queued/)
      }
      const result=machine.result(),all=steps.flatMap(s=>s.signals)
      const values=all.filter(s=>s.kind==='owned-loop-catch').map(s=>s.value)
      assert.deepEqual(values,triple?[0,{kind:'opaque-owned-record',identity:entry+':record'},{kind:'opaque-owned-symbol',identity:entry+':second'}]:
        [0,{kind:'opaque-owned-record',identity:entry+':record'}])
      assert.deepEqual(steps.filter(s=>s.after.ownedLoop?.catcher).map(s=>s.after.ownedLoop.catcher.bound),values)
      assert.deepEqual(steps.filter(s=>s.after.ownedLoop?.cleanup?.pending.kind==='throw').map(s=>s.after.ownedLoop.cleanup.pending.value),[values.at(-1)])
      assert.deepEqual(result.trace.map(([,v])=>v),native.trace.filter(v=>typeof v==='number'))
      assert.equal(result.output,undefined)
      assert.deepEqual(result.rejection,native.rejection)
      assert.deepEqual(all.filter(s=>s.kind==='owned-loop-propagate-rejection').map(s=>s.value),[values.at(-1)])
      const remote=RPC(http('https://fixture.invalid/owned-union-catch'))
      assert.deepEqual(await remote.run({descriptor,envelope},port),result)
      const forgedClaim=structuredClone(descriptor)
      forgedClaim.ownedComposition.completionDomains.push('bigint')
      await assert.rejects(async()=>await remote.run({descriptor:forgedClaim,envelope},port),/capability|descriptor/i)
      const replay={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
      assert.deepEqual(replayLinkedModulePrefix(envelope,replay,port).result,result)
      replay.prefix.find(s=>s.after.ownedLoop?.catcher).after.ownedLoop.catcher.bound=values.at(-1)
      assert.throws(()=>replayLinkedModulePrefix(envelope,replay,port),/mismatch/i)
      const forged=structuredClone(envelope),body=forged.modules[0].steps[shape.loopIndex][2]
      body[shape.bodySite][1][1]=99
      assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked bounded owned async/)
      assert.throws(()=>compile(code.replace('await Promise.resolve(21);','await Promise.resolve(21); observe(reason.value);')),/Invalid bounded owned async/)
    }
  }finally{globalThis.fetch=saved}
})
