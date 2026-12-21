import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runDynamicGraph } from './static-esm-graph.mjs'
import { linkedEnvelopeFormat, linkedEnvelopeDynamicCapability, lowerLinkedModuleEnvelope,
  linkedDynamicCatchFormat, describeLinkedModuleCapability, runLinkedModuleDispatch, createLinkedModuleStepper, linkedReplayWitnessFormat, replayLinkedModulePrefix, requiredLinkedEnvelopeCapability, runLinkedModuleEnvelope } from './linked-module-envelope.mjs'

test('canonical envelope defers literal bundle edges and distinguishes missing from TDZ', async () => {
  const fixtures = ['success', 'missing', 'tdz']
  const readFixture = (fixture) => Object.fromEntries(['setup.js', 'entry.mjs', 'data.mjs', 'unused.mjs'].map((file) => [
    './' + file, readFileSync(new URL('./dynamic-esm-fixtures/' + fixture + '/' + file, import.meta.url), 'utf8'),
  ]))
  const [success, missing, tdz] = fixtures.map(readFixture)
  const expected = [
    { status: 'ok', trace: [['./setup.js', 3], ['./entry.mjs', 3], ['./data.mjs', 2],
      ['./entry.mjs', 8], ['./entry.mjs', true], ['./entry.mjs', 8]] },
    { status: 'ModuleNotFound', trace: [['./setup.js', 3], ['./entry.mjs', 3]] },
    { status: 'ReferenceError', trace: [['./setup.js', 3], ['./entry.mjs', 3], ['./data.mjs', 2]] },
  ]
  let requests = 0
  const observed = []
  class Endpoint extends RpcTarget {
    capabilities() { return [linkedEnvelopeFormat, linkedEnvelopeDynamicCapability] }
    run(plan) {
      const result = runLinkedModuleEnvelope(plan)
      observed.push(...result.trace)
      return result
    }
  }
  const saved = globalThis.fetch
  const endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/async')
    requests++
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const compile = (src) => compileStaticGraph(src, './entry.mjs', { dynamic: true })
    const old = [success, missing, tdz].map((src) => JSON.parse(JSON.stringify(compile(src))))
    const plans = old.map(lowerLinkedModuleEnvelope)
    for (const plan of plans) {
      assert.equal(plan.format, linkedEnvelopeFormat)
      assert.equal(requiredLinkedEnvelopeCapability(plan), linkedEnvelopeDynamicCapability)
    }
    const entry = plans[0].modules.find((m) => m.url === './entry.mjs')
    assert.deepEqual(entry.requests, ['./setup.js'])
    assert(entry.steps.some((op) => op[0] === 'deferred-import' && op[2] === './data.mjs'))
    assert.throws(() => compile({
      ...success, './entry.mjs': success['./entry.mjs'].replace("'./data.mjs'", "'./' + 'data.mjs'"),
    }), /literal bundle import/)
    assert.throws(() => compile({
      ...success, './entry.mjs': success['./entry.mjs'].replace('./data.mjs', 'https://example.invalid/data.mjs'),
    }), /literal bundle import/)
    assert.throws(() => compile({
      ...success, './data.mjs': success['./data.mjs'] + "const nested = await import('./unused.mjs');",
    }), /entry-local/)
    assert.throws(() => compileStaticGraph(success, './entry.mjs', { sourceRequests: true }))
    assert.throws(() => compile({
      ...success, './data.mjs': success['./data.mjs'] + "import './entry.mjs';",
    }), /forbids static dependencies/)
    assert.throws(() => compile({
      ...success, './entry.mjs': success['./entry.mjs'].replace('./data.mjs', './entry.mjs'),
    }), /Invalid dynamic import/)

    assert.equal(requests, 0)
    assert.deepEqual(observed, [])
    assert.deepEqual(old.map(runDynamicGraph), expected)
    assert.deepEqual(plans.map((plan) => runLinkedModuleEnvelope(plan)), expected)
    const nativePath = fileURLToPath(new URL('./dynamic-esm-fixtures/native.mjs', import.meta.url))
    const native = fixtures.map((fixture) => JSON.parse(execFileSync('node',
      ['--max-old-space-size=32', nativePath, fixture],
      { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }
    )))
    assert.deepEqual(native, expected.map((result) => ({
      status: result.status, observed: result.trace.map(([, value]) => value),
    })))
    const rpc = RPC(http('https://fixture.invalid/async'))
    assert.deepEqual(await rpc.capabilities(), [linkedEnvelopeFormat, linkedEnvelopeDynamicCapability])
    const bad = structuredClone(plans[0])
    bad.modules.find((module) => module.url === './entry.mjs').steps.find((op) => op[0] === 'deferred-import')[2] = '../outside.mjs'
    await assert.rejects(async () => rpc.run(bad), /Invalid deferred bundle import/)
    const mixed = structuredClone(plans[0])
    mixed.modules.find((module) => module.url === './entry.mjs').steps.push(['pause', 1])
    await assert.rejects(async () => rpc.run(mixed), /deferred target dependency graph/)
    assert.deepEqual(observed, [])
    const before = requests
    assert.deepEqual(await Promise.all(plans.map((plan) => rpc.run(plan))), expected)
    assert.equal(requests - before, 1)
  } finally { globalThis.fetch = saved }
})


test('caught cached dynamic evaluation errors preserve identity without re-running the target', () => {
  const directory = new URL('./dynamic-esm-fixtures/evaluation-cache/', import.meta.url)
  const source = Object.fromEntries(['entry.mjs', 'bad.mjs', 'other.mjs', 'good.mjs'].map((filename) => [
    './' + filename, readFileSync(new URL(filename, directory), 'utf8'),
  ]))
  const compile = (value) => lowerLinkedModuleEnvelope(compileStaticGraph(value, './entry.mjs', { dynamic: 'caught' }))
  const plan = compile(source), machine = createLinkedModuleStepper(plan), prefix = []
  assert.equal(requiredLinkedEnvelopeCapability(plan), linkedDynamicCatchFormat)
  for (let next; (next = machine.step()); prefix.push(next)) {
    assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }).next, next)
  }
  assert.equal(prefix.filter(({ job }) => job.kind === 'import-complete').length, 5)
  const catches = prefix.filter(({ job }) => job.kind === 'import-catch')
  assert.deepEqual(catches.map(({ job }) => job.outcome), ['ReferenceError', 'ReferenceError', 'ReferenceError', 'ok', 'ok'])
  const expected = { status: 'ok', trace: [['./bad.mjs', 2], ['./other.mjs', 5], ['./entry.mjs', true],
    ['./entry.mjs', false], ['./good.mjs', 7], ['./entry.mjs', true]] }
  assert.deepEqual(machine.result(), expected)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('./dynamic-esm-fixtures/native.mjs', import.meta.url)), 'evaluation-cache'],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(native, { status: 'ok', observed: expected.trace.map(([, n]) => n) })
  assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedEnvelopeFormat }), /Invalid deferred bundle import/)
  assert.throws(() => compile({ ...source, './entry.mjs': source['./entry.mjs'].replace('err => err', 'err => 7') }), /identity-only/)
  assert.throws(() => compile({ ...source, './entry.mjs': source['./entry.mjs'].replace('./bad.mjs', './missing.mjs') }), /Invalid dynamic import instruction/)
  assert.throws(() => compile({ ...source, './entry.mjs': source['./entry.mjs'] + '\nobserve(first.message);' }), /only support identity/)
})

test('two owned dynamic imports join one pending evaluation and settle independently', async () => {
  const comparisons = []
  const dir = new URL('./dynamic-esm-fixtures/joined/', import.meta.url)
  const source = Object.fromEntries(['entry.mjs', 'target.mjs'].map((filename) => [
    './' + filename, readFileSync(new URL(filename, dir), 'utf8'),
  ]))
  const compile = (input) => lowerLinkedModuleEnvelope(compileStaticGraph(input, './entry.mjs', { dynamic: 'joined' }))
  const plan = compile(source)
  assert.equal(requiredLinkedEnvelopeCapability(plan), 'portable-linked-module-joined-import/1')
  for (const fulfilled of [true, false]) {
    const options = { fixtureReply: { module: './target.mjs', fulfilled } }
    const machine = createLinkedModuleStepper(plan, options), prefix = []
    for (let next; (next = machine.step()); prefix.push(next)) {
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }, options).next, next)
    }
    assert.deepEqual(prefix.map(({ job }) => job.kind), [
      'start', 'fixture-delivery', 'pause', 'import-complete', 'import-complete', 'import-catch', 'import-catch', 'import-join-complete',
    ])
    const initial = prefix[0]
    assert.deepEqual(initial.after.joinedImports.requests, [
      { alias: 'first', state: 'pending' }, { alias: 'second', state: 'pending' },
    ])
    assert.deepEqual(prefix[5].after.joinedImports.requests.map(({ state }) => state), ['settled', 'queued'])
    assert.equal(prefix[5].after.observationCount, fulfilled ? 3 : 2)
    const pending = initial.signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./dynamic-esm-fixtures/native-joined.mjs', import.meta.url)), fulfilled ? 'resolve' : 'reject'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ pending, trace: machine.result().trace.map(([, n]) => n) }, native)
    assert.deepEqual(runLinkedModuleEnvelope(plan, options), machine.result())
    comparisons.push({ options, expected: machine.result() })
    assert.throws(() => createLinkedModuleStepper(plan, { fixtureReply: { module: './entry.mjs', fulfilled } }), /target-scoped/)
  }
  assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedEnvelopeFormat }), /Invalid joined/)
  assert.throws(() => compile({ ...source, './entry.mjs': source['./entry.mjs'].replace('./target.mjs', './other.mjs') }), /same bundle target/)
  class Endpoint extends RpcTarget {
    capabilities() { return ['portable-linked-module-joined-import/1'] }
    run(data, options) { return runLinkedModuleEnvelope(data, options) }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/joined-import')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/joined-import'))
    assert.deepEqual(await rpc.capabilities(), ['portable-linked-module-joined-import/1'])
    for (const { options, expected } of comparisons) assert.deepEqual(await rpc.run(plan, options), expected)
  } finally { globalThis.fetch = saved }
})

test('separate static importers own continuations into one deferred module evaluation', async () => {
  const comparisons = []
  const dir = new URL('./dynamic-esm-fixtures/two-importers/', import.meta.url)
  const source = Object.fromEntries(['entry.mjs', 'target.mjs', 'left.mjs', 'right.mjs'].map((filename) => [
    './' + filename, readFileSync(new URL(filename, dir), 'utf8'),
  ]))
  const compile = (input) => lowerLinkedModuleEnvelope(compileStaticGraph(input, './entry.mjs', { dynamic: 'branches' }))
  const plan = compile(source)
  assert.equal(requiredLinkedEnvelopeCapability(plan), 'portable-linked-module-two-importers/1')
  for (const fulfilled of [true, false]) {
    const options = { fixtureReply: { module: './target.mjs', fulfilled } }
    const machine = createLinkedModuleStepper(plan, options), prefix = []
    for (let next; (next = machine.step()); prefix.push(next)) {
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }, options).next, next)
    }
    assert.deepEqual(prefix.map(({ job }) => job.kind), [
      'start', 'import-start', 'fixture-delivery', 'pause', 'import-complete', 'import-complete', 'import-catch', 'import-catch',
    ])
    const bindings = prefix[0].after.importerContinuations
    assert.deepEqual(bindings.map(({ url, alias, state }) => [url, alias, state]), [
      ['./left.mjs', 'same', 'pending'], ['./right.mjs', 'same', 'pending'],
    ])
    assert.equal(prefix[0].after.modules.find(({ url }) => url === './target.mjs').status, 'unstarted')
    assert.equal(prefix[6].after.modules.find(({ url }) => url === './entry.mjs').status, 'waiting')
    assert.equal(prefix[6].after.cells.find(({ id }) => id === './right.mjs:val').contents.kind, 'uninitialized')
    assert.deepEqual(prefix[6].after.cells.find(({ id }) => id === './left.mjs:val').contents, { kind: 'number', value: 4 })
    assert.deepEqual(prefix[6].after.importerContinuations.map(({ state }) => state), ['settled', 'queued'])
    const pending = prefix.slice(0, 2).flatMap(({ signals }) => signals
      .filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./dynamic-esm-fixtures/native-joined.mjs', import.meta.url)), fulfilled ? 'resolve' : 'reject', 'branches'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ pending, trace: machine.result().trace.map(([, n]) => n) }, native)
    assert.deepEqual(runLinkedModuleEnvelope(plan, options), machine.result())
    comparisons.push({ options, expected: machine.result() })
  }
  assert.throws(() => compile({ ...source, './right.mjs': "import { val as a } from './left.mjs';" + source['./right.mjs'] }),
    /independent reachable importers/)
  assert.throws(() => createLinkedModuleStepper({ ...plan, format: 'portable-linked-module-joined-import/1' }), /Invalid deferred bundle import/)
  class Endpoint extends RpcTarget {
    capabilities() { return ['portable-linked-module-two-importers/1'] }
    run(data, options) { return runLinkedModuleEnvelope(data, options) }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/two-importers')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/two-importers'))
    assert.deepEqual(await rpc.capabilities(), ['portable-linked-module-two-importers/1'])
    for (const { options, expected } of comparisons) assert.deepEqual(await rpc.run(plan, options), expected)
  } finally { globalThis.fetch = saved }
})

test('quiescent dynamic import cycle reports blocked, with a checked wait graph and no invented rejection', async () => {
  const dir = new URL('./dynamic-esm-fixtures/wait-cycle/', import.meta.url)
  const src = Object.fromEntries(['entry', 'target', 'checkpoint', 'relay', 'control'].map((name) => [
    './' + name + '.mjs', readFileSync(new URL(name + '.mjs', dir), 'utf8'),
  ]))
  const compile = (source) => lowerLinkedModuleEnvelope(compileStaticGraph(source, './entry.mjs', { dynamic: 'blocked' }))
  const plan = compile(src)
  assert.equal(requiredLinkedEnvelopeCapability(plan), 'portable-linked-module-dynamic-wait-cycle/1')
  const machine = createLinkedModuleStepper(plan), first = machine.step(), second = machine.step()
  const options = undefined
  assert.equal(first.job.kind, 'start')
  assert.equal(first.after.blockedWaitCycle, null)
  assert.equal(second.job.kind, 'import-start')
  assert.equal(machine.step(), null)
  const waitCycle = [
    { kind: 'await-import', from: './entry.mjs', to: './target.mjs' },
    { kind: 'static-module', from: './target.mjs', to: './relay.mjs' },
    { kind: 'static-module', from: './relay.mjs', to: './entry.mjs' },
  ]
  assert.deepEqual(second.after.blockedWaitCycle, waitCycle)
  assert.equal(second.after.modules.find(({ url }) => url === './target.mjs').status, 'waiting')
  assert.equal(second.after.modules.find(({ url }) => url === './control.mjs').status, 'unstarted')
  const result = { status: 'BlockedModuleCycle', trace: [['./entry.mjs', 1], ['./checkpoint.mjs', 2]], waitCycle }
  assert.deepEqual(machine.result(), result)
  assert.deepEqual(runLinkedModuleEnvelope(plan, options), result)
  const replay = replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix: [first, second] })
  assert.equal(replay.next, null)
  assert.deepEqual(replay.result, result)
  const forged = structuredClone(second)
  forged.after.blockedWaitCycle.pop()
  assert.throws(() => replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix: [first, forged] }),
    /prefix mismatch/)
  assert.throws(() => compile({ ...src, './relay.mjs': 'observe(3);' }), /static path back/)
  assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedEnvelopeFormat }), /forbids static dependencies/)
  const ordinary = { ...src, './relay.mjs': 'observe(3);' }
  const resolvePlan = lowerLinkedModuleEnvelope(compileStaticGraph(ordinary, './entry.mjs', { dynamic: true }))
  assert.deepEqual(runLinkedModuleEnvelope(resolvePlan).trace.map(([, value]) => value), [1, 2, 3, 8, 8])
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('./dynamic-esm-fixtures/native-wait-cycle.mjs', import.meta.url))],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(native, { outcome: 'pending', trace: [1, 2, 9] })
  class Endpoint extends RpcTarget {
    capabilities() { return ['portable-linked-module-dynamic-wait-cycle/1'] }
    run(data) { return runLinkedModuleEnvelope(data) }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/module-wait-cycle')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/module-wait-cycle'))
    assert.deepEqual(await rpc.capabilities(), ['portable-linked-module-dynamic-wait-cycle/1'])
    assert.deepEqual(await rpc.run(plan), result)
  } finally { globalThis.fetch = saved }
})

test('two importers and a late reader share one intrinsic TLA evaluation and cached namespace or Error identity', async()=>{
  const base=new URL('./dynamic-esm-fixtures/intrinsic-branches/',import.meta.url),entry='./entry.mjs'
  const port={exportRead:{module:entry,export:'latest',type:'number',cell:entry+':latest'}}
  const compile=source=>lowerLinkedModuleEnvelope(compileStaticGraph(source,entry,{dynamic:'intrinsic-branches'}))
  class Endpoint extends RpcTarget { run(request, options) { return runLinkedModuleDispatch(request, options) } }
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/module-intrinsic-branches')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const fixture of ['success','failure']){
      const source=Object.fromEntries(['entry','left','right','target','unused'].map(name=>['./'+name+'.mjs',
        readFileSync(new URL(fixture+'/'+name+'.mjs',base),'utf8')]))
      const envelope=compile(source),descriptor=describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability,'portable-linked-module-intrinsic-two-importers/1')
      const work=createLinkedModuleStepper(envelope,port),records=[]
      for(let step;(step=work.step());)records.push(step)
      const actual=work.result(),signals=records.flatMap(r=>r.signals)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native,{trace:fixture==='success'?[1,2,3,8,4,5,true,7,true,true]:[1,2,3,4,5,true,7,true,true],latest:9})
      assert.deepEqual({trace:actual.trace.map(([,v])=>v),latest:actual.output.value},native)
      const parked=records.find(r=>r.job.kind==='import-start').after
      assert.equal(parked.modules.find(m=>m.url==='./target.mjs').status,'intrinsic-import-await')
      assert.equal(parked.importerContinuations.filter(r=>r.state==='pending').length,2)
      assert.equal(parked.cells.find(c=>c.id==='./target.mjs:value').contents.kind,'uninitialized')
      assert.deepEqual(parked.namespaces,[])
      assert.equal(work.snapshot().modules.find(m=>m.url==='./unused.mjs').status,'unstarted')
      const forged=structuredClone(records),terminal=forged.find(r=>r.signals.some(s=>s.kind==='import-result-bound'))
      terminal.signals.find(s=>s.kind==='import-result-bound').outcome='ok-forged'
      assert.throws(()=>replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,prefix:forged},port),/prefix mismatch/)

      assert.equal(records.filter(r=>r.job.kind==='intrinsic-import-resume').length,1)
      assert.equal(records.filter(r=>r.job.kind==='import-start').length,1)
      assert.deepEqual(signals.filter(s=>s.kind==='import-result-bound').map(s=>s.module),['./left.mjs','./right.mjs',entry])
      const outcome=fixture==='success'?'ok':'SourceThrow'
      assert(signals.filter(s=>s.kind==='import-result-bound').every(s=>s.outcome===outcome))
      assert.equal(work.snapshot().modules.find(m=>m.url==='./target.mjs').status,outcome)
      assert.equal(work.snapshot().cells.find(c=>c.id==='./target.mjs:value').contents.kind,fixture==='success'?'number':'uninitialized')
      assert.equal(work.snapshot().namespaces.length,fixture==='success'?3:0)
      assert.deepEqual(replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
        prefix:JSON.parse(JSON.stringify(records))},port).result,actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/module-intrinsic-branches')).run({descriptor,envelope},port),actual)
      assert.throws(()=>createLinkedModuleStepper(envelope,{...port,fixtureReply:{module:'./target.mjs',fulfilled:true}}),
        /Invalid export read descriptor/)
      assert.throws(()=>createLinkedModuleStepper(envelope,{exportRead:{module:'./left.mjs',export:'outcome',type:'number',cell:'./left.mjs:outcome'}}),
        /Export read cell provenance mismatch/)
      assert.throws(()=>compile({...source,'./target.mjs':source['./target.mjs'].replace('Promise.resolve(11)','pause(1)')}),
        /Expected bounded scalar intrinsic/)
      assert.throws(()=>compile({...source,'./right.mjs':source['./right.mjs'].replace('./target.mjs','../target.mjs')}),
        /Expected entry-local literal bundle import/)
    }
  }finally{globalThis.fetch=saved}
})

test('one dynamic target runs the same intrinsic dependency DAG as a static graph, with transitive completion gating', async()=>{
  const base=new URL('./dynamic-esm-fixtures/intrinsic-import-dag/',import.meta.url),entry='./entry.mjs'
  const port={exportRead:{module:entry,export:'latest',type:'number',cell:entry+':latest'}}
  const compile=source=>lowerLinkedModuleEnvelope(compileStaticGraph(source,entry,{dynamic:'intrinsic-dag-branches'}))
  class Endpoint extends RpcTarget { run(request, options) { return runLinkedModuleDispatch(request, options) } }
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/intrinsic-import-dag')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const fixture of ['success','failure']){
      const source=Object.fromEntries(['entry','left','right','target','relay','leaf','unused'].map(name=>['./'+name+'.mjs',
        readFileSync(new URL(fixture+'/'+name+'.mjs',base),'utf8')]))
      const envelope=compile(source),descriptor=describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability,'portable-linked-module-deferred-intrinsic-dag/1')
      assert.deepEqual(descriptor.deferredIntrinsicDag.owners,['./leaf.mjs','./relay.mjs'])
      assert.deepEqual(descriptor.deferredIntrinsicDag.initiallyReady,['./leaf.mjs'])
      const work=createLinkedModuleStepper(envelope,port),records=[]
      for(let step;(step=work.step());)records.push(step)
      const actual=work.result(),signals=records.flatMap(r=>r.signals)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native,{trace:fixture==='success'?[1,2,3,6,7,8,8,4,5,true,7,true,true]:[1,2,3,4,5,true,7,true,true],latest:9})
      assert.deepEqual({trace:actual.trace.map(([,v])=>v),latest:actual.output.value},native)
      const parked=records.find(r=>r.job.kind==='import-start').after
      assert.deepEqual(parked.importerContinuations.map(r=>r.state),['pending','pending'])
      assert.equal(parked.modules.find(m=>m.url==='./relay.mjs').status,'waiting')
      assert.equal(parked.modules.find(m=>m.url==='./target.mjs').status,'waiting')
      const subtreeOrder=parked.modules.filter(m=>descriptor.deferredIntrinsicDag.members.includes(m.url))
        .sort((a,b)=>a.dfsIndex-b.dfsIndex).map(m=>m.url)
      assert.deepEqual(subtreeOrder,['./target.mjs','./relay.mjs','./leaf.mjs'])
      assert.equal(parked.cells.find(c=>c.id==='./target.mjs:value').contents.kind,'uninitialized')
      assert.deepEqual(parked.namespaces,[])
      assert.equal(records.filter(r=>r.job.kind==='import-start').length,1)
      const final=signals.find(s=>s.kind==='intrinsic-import-dag-settled')
      assert.equal(final.status,fixture==='success'?'ok':'PromiseRejection')
      if(fixture==='failure')assert.deepEqual({origin:final.origin,value:final.value},{origin:'./leaf.mjs',value:42})
      const subtreeSource=Object.fromEntries(Object.entries(source).filter(([k])=>descriptor.deferredIntrinsicDag.members.includes(k)))
      const staticEnvelope=lowerLinkedModuleEnvelope(compileStaticGraph(subtreeSource,'./target.mjs',{asyncDag:'intrinsic-dependency-dag'}))
      const staticWork=createLinkedModuleStepper(staticEnvelope), staticJobs=[]
      for(let step;(step=staticWork.step());){
        const {signals,transitions,job}=step
        staticJobs.push({job,transitions,signals})
      }
      const deferredJobs=records.flatMap(row=>row.signals.filter(signal=>signal.kind==='intrinsic-import-dag-step').map(
        ({job,transitions})=>({job,transitions,signals:row.signals.filter(s=>
          ['observe','init','write'].includes(s.kind)&&descriptor.deferredIntrinsicDag.members.includes(s.module))})))
      assert.deepEqual(deferredJobs,staticJobs)
      const staticResult=staticWork.result()
      assert.deepEqual(actual.trace.filter(([url])=>descriptor.deferredIntrinsicDag.members.includes(url)),staticResult.trace)
      assert.equal(work.snapshot().namespaces.length,fixture==='success'?3:0)
      assert.equal(work.snapshot().cells.find(c=>c.id==='./target.mjs:value').contents.kind,fixture==='success'?'number':'uninitialized')
      assert.equal(work.snapshot().modules.find(m=>m.url==='./unused.mjs').status,'unstarted')
      assert.throws(()=>createLinkedModuleStepper(envelope,{...port,fixtureReply:{module:'./leaf.mjs',fulfilled:true}}),/Invalid export read descriptor/)
      const forged=structuredClone(records), reaction=forged.find(r=>r.signals.some(s=>s.kind==='intrinsic-import-dag-settled'))
      reaction.signals.find(s=>s.kind==='intrinsic-import-dag-settled').origin='./relay.mjs'
      assert.throws(()=>replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,prefix:forged},port),/prefix mismatch/)
      assert.deepEqual(replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
        prefix:JSON.parse(JSON.stringify(records))},port).result,actual)
      assert.deepEqual(await RPC(http('https://fixture.invalid/intrinsic-import-dag')).run({descriptor,envelope},port),actual)
      assert.throws(()=>compile({...source,'./entry.mjs':"import './leaf.mjs';\n"+source['./entry.mjs']}),
        /Expected two independent and one late importer/)
    }
  }finally{globalThis.fetch=saved}
})

test('distinct deferred roots share one intrinsic dependency evaluation, with separate namespaces or the same failure',async()=>{
  const base=new URL('./dynamic-esm-fixtures/shared-intrinsic-import-dag/',import.meta.url), entry='./entry.mjs'
  const compile=source=>lowerLinkedModuleEnvelope(compileStaticGraph(source,entry,{dynamic:'shared-intrinsic-dag'}))
  const port={exportRead:{module:entry,export:'latest',type:'number',cell:entry+':latest'}}
  const saved=globalThis.fetch
  class Endpoint extends RpcTarget { run(request,options){return runLinkedModuleDispatch(request,options)} }
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/shared-intrinsic-import-dag')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const fixture of ['success','failure']){
      const source=Object.fromEntries(['entry','left','right','target','other','relay','leaf','unused'].map(name=>['./'+name+'.mjs',
        readFileSync(new URL(fixture+'/'+name+'.mjs',base),'utf8')]))
      const envelope=compile(source),descriptor=describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability,'portable-linked-module-shared-deferred-intrinsic-dag/1')
      assert.deepEqual(descriptor.deferredIntrinsicDag.targets,['./other.mjs','./target.mjs'])
      assert.deepEqual(descriptor.deferredIntrinsicDag.initiallyReady,['./leaf.mjs'])
      const work=createLinkedModuleStepper(envelope,port),records=[]
      for(let step;(step=work.step());)records.push(step)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const actual=work.result()
      assert.deepEqual(native,{trace:fixture==='success'?[1,2,3,6,7,8,8,12,8,4,5,false,7,true,false]:
        [1,2,3,4,5,true,7,true,true],latest:9})
      assert.deepEqual({trace:actual.trace.map(([,v])=>v),latest:actual.output.value},native)
      const starts=records.filter(r=>r.job.kind==='import-start')
      assert.deepEqual(starts.map(r=>r.job.url),['./target.mjs','./other.mjs'])
      assert.equal(starts[1].after.modules.find(m=>m.url==='./leaf.mjs').status,'intrinsic-import-await')
      assert.deepEqual(starts[1].after.namespaces,[])
      assert.equal(actual.trace.filter(([url])=>url==='./leaf.mjs').length,1)
      const terminal=records.flatMap(r=>r.signals).filter(s=>s.kind==='intrinsic-import-dag-settled')
      assert.equal(terminal.length,2)
      for(const result of terminal){
        assert.equal(result.status,fixture==='success'?'ok':'PromiseRejection')
        if(fixture==='failure')assert.deepEqual([result.origin,result.value],['./leaf.mjs',42])
      }
      assert.equal(work.snapshot().namespaces.length,fixture==='success'?3:0)
      assert.equal(work.snapshot().modules.find(m=>m.url==='./unused.mjs').status,'unstarted')
      assert.deepEqual(await RPC(http('https://fixture.invalid/shared-intrinsic-import-dag')).run({descriptor,envelope},port),actual)
      assert.deepEqual(replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
        prefix:JSON.parse(JSON.stringify(records))},port).result,actual)
      assert.throws(()=>compile({...source,'./right.mjs':source['./right.mjs'].replace('./other.mjs','./target.mjs')}),/Expected two independent/)
      assert.throws(()=>compile({...source,'./other.mjs':source['./other.mjs'].replace('./relay.mjs','./leaf.mjs')}),
        /Expected two independent/)
      const forged=JSON.parse(JSON.stringify(records))
      forged.find(r=>r.job.kind==='import-start'&&r.job.url==='./other.mjs').job.url='./target.mjs'
      assert.throws(()=>replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,prefix:forged},port),/prefix mismatch/)
      assert.throws(()=>createLinkedModuleStepper(envelope,{...port,fixtureReply:{module:'./leaf.mjs',fulfilled:true}}),/Invalid export read descriptor/)
    }
  }finally{globalThis.fetch=saved}
})

test('deferred intrinsic SCC reuses static condensation: reversed native DFS root changes TDZ into export publication',async()=>{
  const base=new URL('./lexical-callable-fixtures/intrinsic-condensation/',import.meta.url),entry='./deferred.mjs',target='./entry.mjs'
  const port={exportRead:{module:entry,export:'latest',type:'number',cell:entry+':latest'}}
  const compile=source=>lowerLinkedModuleEnvelope(compileStaticGraph(source,entry,{dynamic:'intrinsic-condensation'}))
  const saved=globalThis.fetch
  class Endpoint extends RpcTarget { run(request,options){return runLinkedModuleDispatch(request,options)} }
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/deferred-condensation')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const [mode,root] of [['rootsuccess','./right.mjs'],['tailtdz','./left.mjs']]){
      const source=Object.fromEntries(['deferred','importleft','importright','entry','left','right','external'].map(name=>['./'+name+'.mjs',
        readFileSync(new URL(mode+'/'+name+'.mjs',base),'utf8')]))
      const success=mode==='rootsuccess',envelope=compile(source),descriptor=describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability,'portable-linked-module-deferred-intrinsic-condensation/1')
      assert.equal(descriptor.deferredIntrinsicDag.component.cycleRoot,root)
      const outer=createLinkedModuleStepper(envelope,port), records=[]
      for(let step;(step=outer.step());)records.push(step)
      const inner=createLinkedModuleStepper(lowerLinkedModuleEnvelope(compileStaticGraph(
        Object.fromEntries(descriptor.deferredIntrinsicDag.members.map(id=>[id,source[id]])),target,{asyncDag:'intrinsic-condensation',namespaces:true})))
      const jobs=[]
      for(let step;(step=inner.step());)jobs.push({job:step.job,transitions:step.transitions})
      const signals=records.flatMap(r=>r.signals), actual=outer.result()
      assert.deepEqual(signals.filter(s=>s.kind==='intrinsic-import-dag-step').map(({job,transitions})=>({job,transitions})),jobs)
      assert.deepEqual(actual.trace.filter(([id])=>descriptor.deferredIntrinsicDag.members.includes(id)),inner.result().trace)
      const start=records.find(r=>r.job.kind==='import-start').after
      assert.equal(start.modules.find(m=>m.url==='./right.mjs').cycleRoot,root)
      assert.equal(start.cells.find(c=>c.id==='./left.mjs:value').contents.kind,success?'number':'uninitialized')
      assert.equal(start.cells.find(c=>c.id===target+':latest').contents.kind,'uninitialized')
      assert.deepEqual(start.namespaces,[])
      const end=outer.snapshot(),published=end.cells.find(c=>c.id===target+':latest')
      assert.equal(end.namespaces.length,success?3:0)
      assert.equal(records.filter(r=>r.job.kind==='import-start').length,1)
      assert.equal(signals.filter(s=>s.kind==='evaluation-rejection-caught').length,success?0:3)
      const terminal=signals.find(s=>s.kind==='intrinsic-import-dag-settled')
      assert.equal(terminal.status,success?'ok':'ReferenceError')
      if(!success)assert.equal(terminal.origin,'./right.mjs')
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native-deferred.mjs',base)),mode],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace:actual.trace.map(([,v])=>v),latest:actual.output.value,target:success?published.contents.value:terminal.status},native)
      assert.deepEqual(await RPC(http('https://fixture.invalid/deferred-condensation')).run({descriptor,envelope},port),actual)
      const endOfPrefix=Math.min(17,records.length)
      const replay=replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
        prefix:JSON.parse(JSON.stringify(records.slice(0,endOfPrefix)))},port)
      assert.deepEqual(replay.snapshot,records[endOfPrefix-1].after)
      if(endOfPrefix===records.length)assert.deepEqual(replay.result,actual)
      else assert.deepEqual(replay.next,records[endOfPrefix])
      assert.throws(()=>createLinkedModuleStepper(envelope,{...port,fixtureReply:{module:'./right.mjs',fulfilled:true}}),
        /Invalid export read descriptor/)
      const forged=structuredClone(descriptor)
      forged.deferredIntrinsicDag.component.cycleRoot=success?'./left.mjs':'./right.mjs'
      assert.throws(()=>runLinkedModuleDispatch({descriptor:forged,envelope},port),/descriptor mismatch/)
      assert.throws(()=>compile({...source,[entry]:"import './right.mjs';\n"+source[entry]}),/Expected two independent/)
    }
  }finally{globalThis.fetch=saved}
})

test('eager and deferred roots attach to a single active intrinsic evaluation and share its rejection',async()=>{
  const fixtureBase=new URL('./dynamic-esm-fixtures/eager-deferred/',import.meta.url),entry='./entry.mjs'
  const compile=source=>lowerLinkedModuleEnvelope(compileStaticGraph(source,entry,{dynamic:'eager-deferred-intrinsic'}))
  const port={exportRead:{module:entry,export:'latest',type:'number',cell:entry+':latest'}}
  const saved=globalThis.fetch
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/eager-deferred')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const fixture of ['success','failure']){
      const source=Object.fromEntries(['entry','eager','requester','target','relay','leaf'].map(id=>['./'+id+'.mjs',
        readFileSync(new URL(fixture+'/'+id+'.mjs',fixtureBase),'utf8')]))
      const envelope=compile(source),descriptor=describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability,'portable-linked-module-eager-deferred-intrinsic-dag/1')
      assert.equal(descriptor.deferredIntrinsicDag.eagerRoot,'./eager.mjs')
      const work=createLinkedModuleStepper(envelope,port),records=[]
      for(let step;(step=work.step());)records.push(step)
      const active=records[0].after
      assert.equal(active.modules.find(m=>m.url==='./leaf.mjs').status,'intrinsic-import-await')
      assert.equal(active.modules.find(m=>m.url==='./target.mjs').status,'unstarted')
      assert.equal(active.modules.find(m=>m.url==='./eager.mjs').status,'waiting')
      const added=records.find(r=>r.job.kind==='import-start')
      assert.ok(added.signals.some(s=>s.kind==='intrinsic-import-dag-step'&&s.transitions.some(row=>
        row[0]==='parent'&&row[1]==='./relay.mjs'&&row[2]==='./target.mjs')))
      assert.equal(added.after.modules.find(m=>m.url==='./leaf.mjs').status,'intrinsic-import-await')
      assert.deepEqual(added.after.namespaces,[])
      const result=work.result(),terminal=work.snapshot()
      assert.equal(result.trace.filter(([id])=>id==='./leaf.mjs').length,1)
      const published=terminal.cells.find(c=>c.id==='./target.mjs:value')
      assert.equal(terminal.cells.find(c=>c.id==='./eager.mjs:visible').contents.kind,
        fixture==='success'?'number':'uninitialized')
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',fixtureBase)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const settled=records.flatMap(r=>r.signals).filter(s=>s.kind==='intrinsic-import-dag-settled')
      assert.equal(settled.length,2)
      if(fixture==='failure') {
        assert.equal(result.rejectionOrigin,'./leaf.mjs')
        assert.ok(settled.every(s=>s.origin==='./leaf.mjs'&&s.value===42))
        assert.equal(published.contents.kind,'uninitialized')
        assert.equal(terminal.namespaces.length,0)
      } else {
        assert.equal(result.output.value,50)
        assert.deepEqual(terminal.namespaces.map(n=>n.module),['./target.mjs','./target.mjs'])
      }
      assert.deepEqual(native,fixture==='success'?{trace:[20,3,6,7,30,8,8,8,21,8,true],entry:50,target:8}:
        {trace:[20,3,21],entry:42,target:42})
      assert.deepEqual({trace:result.trace.map(([,v])=>v),entry:result.output?.value??result.rejection,
        target:published.contents.value??settled.find(s=>s.module==='./target.mjs').value},native)
      assert.deepEqual(await RPC(http('https://fixture.invalid/eager-deferred')).run({descriptor,envelope},port),result)
      const length=Math.min(records.length,17),witness={format:linkedReplayWitnessFormat,envelope,
        prefix:JSON.parse(JSON.stringify(records.slice(0,length)))}
      const replay=replayLinkedModulePrefix(envelope,witness,port)
      assert.deepEqual(replay.snapshot,records[length-1].after)
      assert.deepEqual(replay.next,records[length]??null)
      const forged=structuredClone(descriptor)
      forged.deferredIntrinsicDag.eagerRoot='./target.mjs'
      assert.throws(()=>runLinkedModuleDispatch({descriptor:forged,envelope},port),/descriptor mismatch/)
      assert.throws(()=>compile({...source,[entry]:source[entry].replace(/^(.*)\n(.*)\n/, '$2\n$1\n')}),/Expected two independent/)
      assert.throws(()=>createLinkedModuleStepper(envelope,{...port,fixtureReply:{module:'./leaf.mjs',fulfilled:true}}),/Invalid export read descriptor/)
    }
  }finally{globalThis.fetch=saved}
})
