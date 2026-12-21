import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { lowerReferenceIntrinsicBody, compileStaticGraph } from './static-esm-graph.mjs'
import { createSccTransitionStepper } from './reference-scc.mjs'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { createLinkedModuleStepper, describeLinkedModuleCapability, lowerLinkedModuleEnvelope, runLinkedModuleDispatch,
  linkedIntrinsicSiblingsFormat, linkedIntrinsicCompetingSiblingsFormat, linkedIntrinsicDependencyDagFormat, linkedIntrinsicCondensationFormat, linkedReplayWitnessFormat, replayLinkedModulePrefix } from './linked-module-envelope.mjs'
import { transitionIntrinsicPromiseJob } from './promise-reaction.mjs'

test('independently lowered intrinsic chains share the existing FIFO with nested adoption enqueue', () => {
  const files = new URL('./lexical-callable-fixtures/intrinsic-interleave/', import.meta.url)
  const source = name => readFileSync(new URL(name + '.mjs', files), 'utf8')
  const left = lowerReferenceIntrinsicBody(source('left'), { adoption: true })
  const right = lowerReferenceIntrinsicBody(source('right'))
  const records = [
    { id: 'entry', requests: ['left', 'right'], body: lowerReferenceIntrinsicBody('observe(99)') },
    { id: 'left', requests: [], body: left },
    { id: 'right', requests: [], body: right },
  ]
  const machine = createSccTransitionStepper('entry', records, undefined, true)
  const first = machine.step()
  assert.equal(first.job.kind, 'start')
  assert.throws(() => machine.step({ owner: 'left', occurrence: 1, fulfilled: true }), /Fixture reply is not currently admissible/)
  const jobs = []
  for (let r; (r = machine.step());) jobs.push(r.job)
  assert.deepEqual(jobs.map(j => [j.url, j.kind, j.stage ?? null, j.scalar ?? null]), [
    ['left', 'then', 1, 2], ['right', 'then', 1, 4],
    ['left', 'then', 2, 3], ['right', 'then', 2, 8],
    ['left', 'adopt', 2, 5], ['right', 'resume', null, 13],
    ['left', 'forward', 2, 5], ['right', 'settle', null, null],
    ['left', 'then', 3, 5], ['left', 'resume', null, 8], ['left', 'settle', null, null],
  ])
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(result.trace.map(([, value]) => value), native)
  assert.deepEqual(native, [1, 2, 22, 11, 99])
  assert.throws(() => lowerReferenceIntrinsicBody(source('left').replace('x + 1', 'x + notbound'), { adoption: true }),
    /scalar parameter/)
  assert.throws(() => lowerReferenceIntrinsicBody('const Promise = fake; await Promise.resolve(1).then(x => x + 1)'),
    /Unsupported reference intrinsic statement/)
  assert.throws(() => transitionIntrinsicPromiseJob({ kind: 'adopt', fulfilled: true, scalar: 4, handlers: [null, null] }),
    /Unexpected handlers/)
})

test('closed intrinsic sibling DAG negotiates on existing linked Cap’n Web transport without receipt authority', async () => {
  const files = new URL('./lexical-callable-fixtures/intrinsic-interleave/', import.meta.url)
  const source = name => readFileSync(new URL(name, files), 'utf8')
  const options = { asyncDag: 'intrinsic-siblings-dag', namespaces: true }
  const saved = globalThis.fetch
  class Endpoint extends RpcTarget {
    run(request, readOptions) { return runLinkedModuleDispatch(request, readOptions) }
  }
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/intrinsic-sibling-dag')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/intrinsic-sibling-dag'))
    for (const mode of ['success', 'reject']) {
      const entry = mode === 'success' ? './entry.mjs' : './failure.mjs'
      const sibling = mode === 'success' ? './right.mjs' : './rejected.mjs'
      const sources = { [entry]: source(entry.slice(2)),
        './left.mjs': source('left.mjs'), [sibling]: source(sibling.slice(2)) }
      const envelope = lowerLinkedModuleEnvelope(compileStaticGraph(sources, entry, options))
      const descriptor = describeLinkedModuleCapability(envelope)
      assert.deepEqual([descriptor.capability, descriptor.family, descriptor.topology, descriptor.awaits, descriptor.sccWidth],
        [linkedIntrinsicSiblingsFormat, 'intrinsic-sibling-dag', 'two-ready-intrinsic-sibling-owners', 2, 0])
      const readOptions = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
      const machine = createLinkedModuleStepper(envelope, readOptions)
      const first = machine.step()
      assert.deepEqual(first.after.queue.map(j => [j.url, j.kind]), [['./left.mjs', 'then'], [sibling, 'then']])
      assert.equal(first.after.records.find(r => r.id === entry).pending, 2)
      const records = [first]
      for (let r; (r = machine.step());) records.push(r)
      const local = machine.result()
      const request = { descriptor, envelope }
      assert.deepEqual(await rpc.run(request, readOptions), local)
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, readOptions).result, local)
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native-wire.mjs', files)), mode], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual({ status: local.status, observed: local.trace.map(([, value]) => value),
        ...(local.output ? { latest: local.output.value } : { rejection: local.rejection }) }, native)
      assert.deepEqual(native, mode === 'success' ? { status: 'ok', observed: [1, 2, 22, 11, 99], latest: 100 } :
        { status: 'PromiseRejection', observed: [1, 2, 11], rejection: 42 })
      if (mode === 'reject') assert.equal(records.at(-1).after.cells.find(c => c.id === entry + ':latest').contents.kind, 'uninitialized')
      assert.throws(() => createLinkedModuleStepper(envelope, { fixtureReplies: [] }), /does not admit fixture replies/)
      const forged = structuredClone(envelope)
      forged.modules.find(m => m.url === sibling).requests.push('./left.mjs')
      assert.throws(() => createLinkedModuleStepper(forged), /sibling DAG topology/)
      assert.throws(() => runLinkedModuleDispatch({ ...request, descriptor: { ...descriptor, awaits: 1 } }), /descriptor mismatch/)
      assert.throws(() => compileStaticGraph(sources, entry, { asyncDag: 'intrinsic-adoption-outcome-scc', namespaces: true, sourceRequests: true }),
        /Explicit source requests/)
      if (mode === 'reject') assert.throws(() => compileStaticGraph({ ...sources, './left.mjs':
        sources['./left.mjs'].replace('Promise.resolve(2)', 'Promise.reject(2)') }, entry, options),
      /sibling DAG topology/)
    }
  } finally { globalThis.fetch = saved }
})

test('competing intrinsic sibling rejections latch the first propagated error, not the last scalar', async () => {
  const files = new URL('./lexical-callable-fixtures/competing-rejections/', import.meta.url)
  const source = name => readFileSync(new URL(name + '.mjs', files), 'utf8')
  const options = { asyncDag: 'intrinsic-competing-siblings-dag', namespaces: true }
  const saved = globalThis.fetch
  class Endpoint extends RpcTarget {
    run(request, readOptions) { return runLinkedModuleDispatch(request, readOptions) }
  }
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/competing-sibling-rejections')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/competing-sibling-rejections'))
    for (const [mode, owners, expected] of [
      ['slowfirst', ['slow', 'fast'], [42, 'fast']],
      ['fastfirst', ['fast', 'slow'], [42, 'fast']],
      ['fasttie', ['fast', 'peer'], [42, 'fast']],
      ['peertie', ['peer', 'fast'], [73, 'peer']],
    ]) {
      const module = name => './' + name + '.mjs'
      const entry = module(mode)
      const sources = Object.fromEntries([mode, ...owners].map(name => [module(name), source(name)]))
      const envelope = lowerLinkedModuleEnvelope(compileStaticGraph(sources, entry, options))
      const descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, linkedIntrinsicCompetingSiblingsFormat)
      const read = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
      const machine = createLinkedModuleStepper(envelope, read)
      const first = machine.step(), records = [first]
      assert.deepEqual(first.after.queue.map(j => j.url), owners.map(module))
      for (let r; (r = machine.step());) records.push(r)
      const result = machine.result()
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native.mjs', files)), mode],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      const final = records.at(-1).after
      const failures = new Map(final.records.map(r => [r.id, r.failure]))
      const winner = module(expected[1])
      assert.deepEqual([result.rejection, result.rejectionOrigin], [expected[0], winner])
      assert.deepEqual({ failure: result.rejection, siblingFailures: owners.map(owner => failures.get(module(owner)).value),
        repeat: failures.get(entry).value, trace: result.trace.map(([, value]) => value) }, native)
      const failureJobs = records.filter(r => r.job.kind === 'settle' && r.job.outcome === 'PromiseRejection')
      assert.equal(failureJobs.length, 2)
      assert.equal(failureJobs[0].job.url, winner)
      assert.deepEqual(failureJobs.map(r => r.after.records.find(m => m.id === entry).failure),
        Array.from({ length: 2 }, () => ({ value: expected[0], origin: winner })))
      assert(failureJobs[1].transitions.some(row => row[0] === 'reject' && row[1] === failureJobs[1].job.url))
      assert(!failureJobs[1].transitions.some(row => row[0] === 'reject' && row[1] === entry))
      assert.equal(final.cells.find(c => c.id === entry + ':latest').contents.kind, 'uninitialized')
      assert.equal(result.output, undefined)
      assert.deepEqual(await rpc.run({ descriptor, envelope }, read), result)
      const witness = { format: linkedReplayWitnessFormat, envelope, prefix: JSON.parse(JSON.stringify(records)) }
      assert.deepEqual(replayLinkedModulePrefix(envelope, witness, read).result, result)
      witness.prefix.at(-1).after.records.find(r => r.id === entry).failure.origin = failureJobs[1].job.url
      assert.throws(() => replayLinkedModulePrefix(envelope, witness, read), /prefix mismatch/)
      assert.throws(() => compileStaticGraph(sources, entry, { ...options, asyncDag: 'intrinsic-siblings-dag' }), /sibling DAG topology/)
      assert.throws(() => createLinkedModuleStepper(envelope, { pendingReplies: [] }), /does not admit fixture replies/)
    }
  } finally { globalThis.fetch = saved }
})

test('bounded dependency DAG admits a diamond without duplicating the shared async module', async () => {
  const files = new URL('./lexical-callable-fixtures/intrinsic-diamond/', import.meta.url)
  const modeOptions = { asyncDag: 'intrinsic-dependency-dag', namespaces: true }
  const entry = './entry.mjs', shared = './shared.mjs', left = './left.mjs', right = './right.mjs'
  const load = (mode, filesRoot = files) => Object.fromEntries([entry, left, right, shared].map(filename => [filename,
    readFileSync(new URL(mode + '/' + filename.slice(2), filesRoot), 'utf8')]))
  const compile = sources => lowerLinkedModuleEnvelope(compileStaticGraph(sources, entry, modeOptions))
  const read = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const saved = globalThis.fetch
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/intrinsic-dependency-dag')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/intrinsic-dependency-dag'))
    for (const [mode, observed, origin] of [
      ['success', [1, 11, 2, 3, 22, 99], undefined],
      ['sharedreject', [1], shared],
      ['leftreject', [1, 11, 2, 3], left],
    ]) {
      const envelope = compile(load(mode)), descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, linkedIntrinsicDependencyDagFormat)
      assert.deepEqual(descriptor.intrinsicReadiness, { owners: [shared, left], initiallyReady: [shared],
        terminalRejections: origin ? 1 : 0 })
      const machine = createLinkedModuleStepper(envelope, read), start = machine.step(), records = [start]
      assert.deepEqual(start.after.queue.map(j => [j.url, j.kind]), [[shared, 'then']])
      const initialRecords = new Map(start.after.records.map(r => [r.id, r]))
      assert.deepEqual(initialRecords.get(shared).parents, [left, right])
      assert.deepEqual([initialRecords.get(left).pending, initialRecords.get(right).pending], [1, 1])
      for (let r; (r = machine.step());) records.push(r)
      const result = machine.result()
      assert.deepEqual(await rpc.run({ descriptor, envelope }, read), result)
      const observedIndex = url => records.flatMap(r => r.signals.filter(s => s.kind === 'observe' && s.module === url))
        .map(s => s.value.value)
      assert.deepEqual(observedIndex(shared), origin === shared ? [1] : [1, 11])
      const sharedSettle = records.findIndex(r => r.job.url === shared && r.job.kind === 'settle')
      const firstLeftJob = records.findIndex(r => r.job.url === left && r.job.kind === 'then')
      assert(origin === shared ? firstLeftJob === -1 : firstLeftJob > sharedSettle)
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files)), mode],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual({ status: result.status, observed: result.trace.map(([, n]) => n),
        ...(result.output ? { latest: result.output.value } : { rejection: result.rejection }) }, native)
      assert.deepEqual(native.observed, observed)
      assert.equal(result.rejectionOrigin, origin)
      assert.equal(result.output?.value, origin ? undefined : 100)
      assert.equal(records.at(-1).after.cells.find(c => c.id === entry + ':latest').contents.kind, origin ? 'uninitialized' : 'number')
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, read).result, result)
      assert.throws(() => runLinkedModuleDispatch({ envelope, descriptor: { ...descriptor,
        intrinsicReadiness: { ...descriptor.intrinsicReadiness, initiallyReady: [left] } } }), /descriptor mismatch/)
      assert.throws(() => createLinkedModuleStepper(envelope, { fixtureReplies: [] }), /does not admit fixture replies/)
    }
    const old = new URL('./lexical-callable-fixtures/intrinsic-interleave/', import.meta.url)
    const siblingSources = Object.fromEntries([entry, left, right].map(filename => [filename,
      readFileSync(new URL(filename, old), 'utf8')]))
    const sibling = compile(siblingSources), description = describeLinkedModuleCapability(sibling)
    assert.deepEqual(description.intrinsicReadiness.initiallyReady, [left, right])
    assert.deepEqual(runLinkedModuleDispatch({ envelope: sibling, descriptor: description }, read).trace.map(([, n]) => n), [1, 2, 22, 11, 99])
    const diamond = load('success')
    assert.throws(() => compile({ ...diamond, [shared]: "import './left.mjs';\n" + diamond[shared] }), /dependency DAG topology/)
    assert.throws(() => compile({ ...diamond, [right]: diamond[right] + '\nawait Promise.resolve(1).then(x => x + 1)' }), /intrinsic chain await|dependency DAG topology/)
  } finally { globalThis.fetch = saved }
})

test('bounded condensation keeps DFS-root-dependent TDZ and awaited readiness distinct', async () => {
  const files = new URL('./lexical-callable-fixtures/intrinsic-condensation/', import.meta.url)
  const options = { asyncDag: 'intrinsic-condensation', namespaces: true }
  const entry = './entry.mjs', left = './left.mjs', right = './right.mjs', external = './external.mjs'
  const sources = mode => Object.fromEntries([entry, left, right, external].map(name => [name,
    readFileSync(new URL(mode + '/' + name.slice(2), files), 'utf8')]))
  const read = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const saved = globalThis.fetch
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/intrinsic-condensation')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/intrinsic-condensation'))
    assert.equal(sources('tailtdz')[right], sources('rootsuccess')[right])
    for (const [mode, root, observed] of [
      ['tailsuccess', left, [1, 3, 33, 7, 11, 2, 99]], ['tailtdz', left, [1, 3, 33]], ['rootsuccess', right, [2, 1, 3, 33, 7, 11, 99]],
    ]) {
      const source = sources(mode)
      const envelope = lowerLinkedModuleEnvelope(compileStaticGraph(source, entry, options))
      const descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, linkedIntrinsicCondensationFormat)
      assert.equal(descriptor.sccWidth, 2)
      assert.deepEqual(descriptor.intrinsicReadiness, { owners: [right, external], initiallyReady: [right, external],
        terminalRejections: 0, component: { members: [left, right], cycleRoot: root, internalOwner: right } })
      const machine = createLinkedModuleStepper(envelope, read), first = machine.step(), steps = [first]
      const before = new Map(first.after.records.map(record => [record.id, record]))
      assert.deepEqual(first.after.queue.map(j => j.url), [right, external])
      assert.deepEqual([before.get(left).root, before.get(right).root], [root, root])
      assert.equal(before.get(left).pending, root === left ? 1 : 0)
      assert.equal(first.after.cells.find(c => c.id === left + ':value').contents.kind,
        root === left ? 'uninitialized' : 'number')
      assert.deepEqual(before.get(root).parents, [entry])
      for (let step; (step = machine.step());) steps.push(step)
      const outcome = machine.result(), native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native.mjs', files)), mode], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual({ status: outcome.status, observed: outcome.trace.map(([, value]) => value),
        ...(outcome.output ? { latest: outcome.output.value } : {}) }, native)
      assert.deepEqual(native.observed, observed)
      assert.deepEqual(await rpc.run({ descriptor, envelope }, read), outcome)
      const replay = { format: linkedReplayWitnessFormat, envelope, prefix: JSON.parse(JSON.stringify(steps)) }
      assert.deepEqual(replayLinkedModulePrefix(envelope, replay, read).result, outcome)
      assert.equal(steps.at(-1).after.cells.find(c => c.id === entry + ':latest').contents.kind,
        mode === 'tailtdz' ? 'uninitialized' : 'number')
      if (mode === 'tailtdz') assert.deepEqual(steps.at(-1).after.records.find(r => r.id === entry).failure, { origin: right })
      const forged = structuredClone(descriptor)
      forged.intrinsicReadiness.component.cycleRoot = root === left ? right : left
      assert.throws(() => runLinkedModuleDispatch({ descriptor: forged, envelope }, read), /descriptor mismatch/)
      assert.throws(() => createLinkedModuleStepper(envelope, { fixtureReplies: [] }), /does not admit fixture replies/)
      assert.throws(() => compileStaticGraph(source, entry, { ...options, asyncDag: 'intrinsic-dependency-dag' }), /dependency DAG topology/)
      assert.throws(() => compileStaticGraph({ ...source, [right]: "import './external.mjs';\n" + source[right] }, entry, options),
        /condensation topology/)
    }
  } finally { globalThis.fetch = saved }
})

test('owned thenable captures its receiver before asynchronous invocation and settles only on the first outcome',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-thenable/',import.meta.url),entry='./entry.mjs'
  const port={exportRead:{module:entry,export:'latest',type:'number',cell:entry+':latest'}}
  const compile=source=>lowerLinkedModuleEnvelope(compileStaticGraph(source,entry,{asyncDag:'owned-thenable-dag'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-thenable')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const [mode,outcome] of [['resolved',7],['before',42],['rejected',22]]){
      const source=Object.fromEntries(['entry','owner','sibling'].map(id=>['./'+id+'.mjs',readFileSync(new URL(mode+'/'+id+'.mjs',base),'utf8')]))
      const envelope=compile(source),descriptor=describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability,'portable-linked-module-owned-thenable-dag/1')
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());)steps.push(step)
      const initial=steps[0]
      assert.deepEqual(initial.after.queue.map(job=>job.kind),['resolve-owned-thenable','then'])
      assert.ok(initial.transitions.some(row=>row[0]==='get-owned-then'&&row[1]==='./owner.mjs'))
      assert.equal(initial.after.cells.find(c=>c.id==='./owner.mjs:result').contents.kind,'uninitialized')
      const adoption=steps[1]
      assert.equal(adoption.job.kind,'resolve-owned-thenable')
      assert.ok(adoption.transitions.some(row=>row[0]==='settle-owned-thenable'&&row[2]===(mode==='resolved')&&row[3]===outcome))
      assert.deepEqual(adoption.after.queue.map(job=>job.kind),['then','resume'])
      assert.equal(adoption.after.cells.find(c=>c.id==='./owner.mjs:result').contents.kind,'uninitialized')
      const result=machine.result(),native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        fileURLToPath(new URL('native.mjs',base)),mode],{timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native,mode==='resolved'?{trace:[1,2,7,9,7,4,7],latest:7}:
        {trace:mode==='before'?[1,2,7,4]:[1,2,7,9,4],reason:outcome})
      assert.deepEqual({trace:result.trace.map(([,v])=>v),...(result.output?{latest:result.output.value}:{reason:result.rejection})},native)
      assert.equal(result.status,mode==='resolved'?'ok':'PromiseRejection')
      if(mode!=='resolved')assert.equal(result.rejectionOrigin,'./owner.mjs')
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-thenable')).run({descriptor,envelope},port),result)
      assert.deepEqual(replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
        prefix:JSON.parse(JSON.stringify(steps))},port).result,result)
      assert.throws(()=>createLinkedModuleStepper(envelope,{fixtureReplies:[]}),/does not admit fixture replies/)
      assert.throws(()=>compile({...source,'./owner.mjs':'const Promise = 1;\n'+source['./owner.mjs']}),/unshadowed Promise|Unsupported syntax/)
      const forged=structuredClone(envelope)
      forged.modules.find(m=>m.url==='./owner.mjs').steps.find(op=>op[0]==='promise-owned-thenable-await')[2][1].push(['escape',1])
      assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked owned thenable binding/)
      assert.throws(()=>compile({...source,'./owner.mjs':source['./owner.mjs'].replace('observe(this.value);','unmodeled(this.value);')}),
        /Invalid owned then call/)
    }
  }finally{globalThis.fetch=saved}
})

test('Promise resolution reads own then synchronously; throwing lookup and noncallable data never invoke a then job',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-then-property/',import.meta.url), entry='./entry.mjs'
  const compile=source=>lowerLinkedModuleEnvelope(compileStaticGraph(source,entry,{asyncDag:'owned-then-property-dag'}))
  const port={exportRead:{module:entry,export:'latest',type:'number',cell:entry+':latest'}}
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-then-property')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const mode of ['resolved','before','noncallable']){
      const source=Object.fromEntries(['entry','owner','sibling'].map(id=>['./'+id+'.mjs',readFileSync(new URL(mode+'/'+id+'.mjs',base),'utf8')]))
      const envelope=compile(source),descriptor=describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability,'portable-linked-module-owned-thenable-dag/2')
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());)steps.push(step)
      const first=steps[0], result=machine.result()
      assert.equal(first.after.cells.find(c=>c.id==='./owner.mjs:result').contents.kind,'uninitialized')
      assert.deepEqual(first.signals.filter(s=>s.kind==='observe').map(s=>s.value.value),
        mode==='resolved'?[1,10,2]:mode==='before'?[1,7,2]:[1,2])
      assert.equal(steps.flatMap(s=>s.transitions).filter(row=>row[0]==='get-owned-then').length,1)
      assert.equal(steps.filter(s=>s.job.kind==='resolve-owned-thenable').length,mode==='resolved'?1:0)
      assert.ok(first.transitions.some(row=>row[0]===({resolved:'get-owned-then',before:'reject-owned-then-get',noncallable:'fulfill-owned-noncallable-then'})[mode]))
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),mode],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native,mode==='resolved'?{trace:[1,10,2,7,7,4,7],latest:7}:
        mode==='before'?{trace:[1,7,2,4],reason:42}:{trace:[1,2,9,4,9],latest:9})
      assert.deepEqual({trace:result.trace.map(([,v])=>v),...(result.output?{latest:result.output.value}:{reason:result.rejection})},native)
      assert.equal(mode==='before'?result.rejectionOrigin:result.output.value,mode==='before'?'./owner.mjs':mode==='resolved'?7:9)
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-then-property')).run({descriptor,envelope},port),result)
      assert.deepEqual(replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
        prefix:JSON.parse(JSON.stringify(steps))},port).result,result)
      if(mode==='noncallable'){
        assert.throws(()=>compile({...source,'./owner.mjs':source['./owner.mjs'].replace('(await Promise.resolve({value: 9, then: 0})).value','await Promise.resolve({value: 9, then: 0})')}),
          /Invalid owned then property or projection/)
        assert.ok(!Object.hasOwn(first.after.queue[0],'value')&&!Object.hasOwn(first.after.queue[0],'scalar'))
      }
      const spoof=structuredClone(envelope)
      spoof.format='portable-linked-module-owned-thenable-dag/1'
      assert.throws(()=>createLinkedModuleStepper(spoof),/Invalid linked owned thenable binding/)
    }
  }finally{globalThis.fetch=saved}
})

test('nested owned resolution locks outer resolver, runs inner Get synchronously and queues a separate owned adoption',async()=>{
  const base=new URL('./lexical-callable-fixtures/owned-nested-thenable/',import.meta.url), entry='./entry.mjs'
  const port={exportRead:{module:entry,export:'latest',type:'number',cell:entry+':latest'}}
  const compile=source=>lowerLinkedModuleEnvelope(compileStaticGraph(source,entry,{asyncDag:'owned-nested-thenable-dag'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/owned-nested-thenable')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const [mode,value] of [['resolved',7],['innerreject',33],['getterthrow',34]]){
      const source=Object.fromEntries(['entry','owner','sibling'].map(id=>['./'+id+'.mjs',readFileSync(new URL(mode+'/'+id+'.mjs',base),'utf8')]))
      const envelope=compile(source),descriptor=describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability,'portable-linked-module-owned-thenable-dag/3')
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());)steps.push(step)
      const invocations=steps.filter(s=>s.job.kind==='resolve-owned-thenable')
      assert.equal(invocations.length,mode==='getterthrow'?1:2)
      const outer=invocations[0]
      assert.deepEqual(outer.signals.map(s=>s.value.value),[5,10,9])
      assert.ok(outer.transitions.some(row=>row[0]==='get-owned-nested-then'))
      assert.equal(outer.after.cells.find(c=>c.id==='./owner.mjs:result').contents.kind,'uninitialized')
      if(mode!=='getterthrow'){
        assert.deepEqual(outer.after.queue.map(job=>job.kind),['then','resolve-owned-thenable'])
        assert.equal(invocations[1].job.occurrence,2)
        assert.deepEqual(invocations[1].signals.map(s=>s.value.value),[7])
        assert.ok(!outer.transitions.some(row=>row[0]==='settle-owned-thenable'))
      }
      const result=machine.result()
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),mode],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace:result.trace.map(([,v])=>v),...(result.output?{latest:result.output.value}:{reason:result.rejection})},native)
      assert.equal(result.output?.value??result.rejection,value)
      assert.equal(result.status,mode==='resolved'?'ok':'PromiseRejection')
      if(mode!=='resolved')assert.equal(result.rejectionOrigin,'./owner.mjs')
      assert.deepEqual(await RPC(http('https://fixture.invalid/owned-nested-thenable')).run({descriptor,envelope},port),result)
      assert.deepEqual(replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
        prefix:JSON.parse(JSON.stringify(steps))},port).result,result)
      const forged=structuredClone(envelope)
      const recipe=forged.modules.find(m=>m.url==='./owner.mjs').steps.find(op=>op[0]==='promise-owned-thenable-await')[2]
      recipe[1].push(['resolve-nested',[11,[['resolve',11]]]])
      assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked owned thenable binding/)
    }
  }finally{globalThis.fetch=saved}
})

test('Promise.all consumes actual intrinsic computations in reaction order but projects values in input order',async()=>{
  const base=new URL('./lexical-callable-fixtures/computed-all/',import.meta.url), entry='./entry.mjs'
  const port={exportRead:{module:entry,export:'latest',type:'number',cell:entry+':latest'}}
  const compile=source=>lowerLinkedModuleEnvelope(compileStaticGraph(source,entry,{asyncDag:'computed-all-dag'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/computed-all')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const [mode,value] of [['left',13],['right',21],['rejection',42]]){
      const source=Object.fromEntries(['entry','owner','sibling'].map(id=>['./'+id+'.mjs',readFileSync(new URL(mode+'/'+id+'.mjs',base),'utf8')]))
      const envelope=compile(source),descriptor=describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability,'portable-linked-module-computed-all-dag/1')
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());)steps.push(step)
      const result=machine.result(), failed=mode==='rejection'
      assert.deepEqual(steps[0].after.queue.map(job=>job.kind),['computed-all-then','computed-all-then','then'])
      const arrivals=steps.filter(step=>step.job.kind==='computed-all-input')
      assert.deepEqual(arrivals.map(step=>step.job.inputIndex),[1,0])
      const first=arrivals[0].after.records.find(r=>r.id==='./owner.mjs').computedAll
      assert.deepEqual(first,{slots:[null,{fulfilled:!failed,payload:failed?42:21}],arrived:[1],settled:failed})
      const second=arrivals[1].after.records.find(r=>r.id==='./owner.mjs').computedAll
      assert.deepEqual(second,{slots:[{fulfilled:!failed,payload:failed?43:13},{fulfilled:!failed,payload:failed?42:21}],
        arrived:[1,0],settled:true})
      assert.equal(arrivals[0].after.cells.find(c=>c.id==='./owner.mjs:result').contents.kind,'uninitialized')
      assert.equal(steps.filter(s=>s.job.kind==='resume'&&s.job.url==='./owner.mjs').length,1)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),mode],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native,failed?{trace:[1,2,11,21,12,4,13],reason:42}:
        {trace:[1,2,11,21,12,4,13,value,value],latest:value})
      assert.deepEqual({trace:result.trace.map(([,v])=>v),...(result.output?{latest:result.output.value}:{reason:result.rejection})},native)
      assert.equal(result.output?.value??result.rejection,value)
      if(failed)assert.equal(result.rejectionOrigin,'./owner.mjs')
      assert.deepEqual(await RPC(http('https://fixture.invalid/computed-all')).run({descriptor,envelope},port),result)
      assert.deepEqual(replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
        prefix:JSON.parse(JSON.stringify(steps))},port).result,result)
      assert.throws(()=>createLinkedModuleStepper(envelope,{fixtureReplies:[]}),/does not admit fixture replies/)
      assert.throws(()=>compile({...source,'./owner.mjs':source['./owner.mjs'].replace('observe(11)','unmodeled(11)')}),
        /Expected one bounded computation observation/)
    }
  }finally{globalThis.fetch=saved}
})

test('computed allSettled and race share indexed reaction queue, but only race publishes on first arrival',async()=>{
  const base=new URL('./lexical-callable-fixtures/computed-aggregate/',import.meta.url), entry='./entry.mjs'
  const compile=source=>lowerLinkedModuleEnvelope(compileStaticGraph(source,entry,{asyncDag:'computed-aggregate-dag'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/computed-aggregate')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const [fixture,value] of [['settled',false],['reason',43],['racefirst',21],['racefail',42]]){
      const mode=fixture.startsWith('race')?'race':'allSettled'
      const port={exportRead:{module:entry,export:'latest',type:typeof value,cell:entry+':latest'}}
      const source=Object.fromEntries(['entry','owner','sibling'].map(id=>['./'+id+'.mjs',readFileSync(new URL(fixture+'/'+id+'.mjs',base),'utf8')]))
      const envelope=compile(source),descriptor=describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability,'portable-linked-module-computed-aggregate-dag/1')
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());)steps.push(step)
      const result=machine.result(), arrivals=steps.filter(r=>r.job.kind==='computed-aggregate-input')
      assert.deepEqual(arrivals.map(r=>r.job.inputIndex),[1,0])
      const first=arrivals[0].after.records.find(r=>r.id==='./owner.mjs').computedAggregate
      assert.deepEqual(first,{mode,slots:[null,{fulfilled:fixture!=='racefail',payload:fixture==='racefail'?42:21}],arrived:[1],settled:mode==='race'})
      assert.equal(arrivals[0].after.cells.find(c=>c.id==='./owner.mjs:result').contents.kind,'uninitialized')
      const ownResume=steps.findIndex(r=>r.job.kind==='resume'&&r.job.url==='./owner.mjs')
      assert.equal(ownResume<steps.indexOf(arrivals[1]),mode==='race')
      assert.equal(result.output?.value??result.rejection,value)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native,fixture==='racefail'?{trace:[1,2,11,21,12,4,13],reason:42}:
        {trace:[1,2,11,21,12,4,13,value,value],latest:value})
      assert.deepEqual({trace:result.trace.map(([,v])=>v),...(result.output?{latest:result.output.value}:{reason:result.rejection})},native)
      assert.deepEqual(await RPC(http('https://fixture.invalid/computed-aggregate')).run({descriptor,envelope},port),result)
      assert.deepEqual(replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
        prefix:JSON.parse(JSON.stringify(steps))},port).result,result)
      const forged=structuredClone(envelope)
      forged.modules.find(m=>m.url==='./owner.mjs').steps.find(op=>op[0]==='promise-computed-aggregate-bind')[4]=mode==='race'?'allSettled':'race'
      assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked computed aggregate binding/)
      if(fixture==='reason')assert.throws(()=>compile({...source,'./owner.mjs':source['./owner.mjs'].replace('.reason','.value')}),
        /Selected aggregate outcome field is not admitted/)
      assert.throws(()=>createLinkedModuleStepper(envelope,{fixtureReplies:[]}),/does not admit fixture replies/)
    }
  }finally{globalThis.fetch=saved}
})

test('computed Promise.any keeps looking after first rejection and catches only approved ordered AggregateError scalars',async()=>{
  const base=new URL('./lexical-callable-fixtures/computed-any/',import.meta.url),entry='./entry.mjs'
  const compile=source=>lowerLinkedModuleEnvelope(compileStaticGraph(source,entry,{asyncDag:'computed-aggregate-dag'}))
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/computed-any')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const [fixture,value] of [['recover',13],['orderedleft',43],['orderedright',42],['brand',true]]){
      const port={exportRead:{module:entry,export:'latest',type:typeof value,cell:entry+':latest'}}
      const source=Object.fromEntries(['entry','owner','sibling'].map(id=>['./'+id+'.mjs',readFileSync(new URL(fixture+'/'+id+'.mjs',base),'utf8')]))
      const envelope=compile(source),descriptor=describeLinkedModuleCapability(envelope),bothRejected=fixture!=='recover'
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());)steps.push(step)
      const result=machine.result(), arrivals=steps.filter(r=>r.job.kind==='computed-aggregate-input')
      assert.deepEqual(arrivals.map(r=>r.job.inputIndex),[1,0])
      const first=arrivals[0].after.records.find(r=>r.id==='./owner.mjs').computedAggregate
      assert.deepEqual(first,{mode:'any',slots:[null,{fulfilled:false,payload:42}],arrived:[1],settled:false})
      assert.equal(arrivals[0].after.cells.find(c=>c.id==='./owner.mjs:result').contents.kind,'uninitialized')
      const catchSteps=steps.filter(r=>r.job.kind==='computed-any-catch')
      assert.equal(catchSteps.length,bothRejected?1:0)
      if(bothRejected){
        const catchStep=catchSteps[0]
        assert.equal(steps.indexOf(catchStep),steps.indexOf(arrivals[1])+1)
        assert.deepEqual(arrivals[1].after.records.find(r=>r.id==='./owner.mjs').computedAggregate.slots,
          [{fulfilled:false,payload:43},{fulfilled:false,payload:42}])
        assert.ok(!Object.hasOwn(catchStep.job,'payload'))
        assert.equal(catchStep.after.cells.find(c=>c.id==='./owner.mjs:result').contents.kind,'uninitialized')
        assert.equal(catchStep.after.queue[0].scalar,value)
      }
      assert.equal(result.output.value,value)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual(native,{trace:[1,2,11,21,12,4,13,value,value],latest:value})
      assert.deepEqual({trace:result.trace.map(([,v])=>v),latest:result.output.value},native)
      assert.deepEqual(await RPC(http('https://fixture.invalid/computed-any')).run({descriptor,envelope},port),result)
      assert.deepEqual(replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
        prefix:JSON.parse(JSON.stringify(steps))},port).result,result)
      if(bothRejected){
        const raw=source['./owner.mjs'].replace(/\.catch\(error => [^\n]+\)/,'')
        assert.throws(()=>compile({...source,'./owner.mjs':raw}),/Invalid computed aggregate inputs or catch projection/)
        assert.throws(()=>compile({...source,'./owner.mjs':source['./owner.mjs'].replace(/error => [^\n]+\)/,'error => error.errors)')}),
          /Expected owned AggregateError scalar reason or name check/)
      }
    }
  }finally{globalThis.fetch=saved}
})

test('computed finally preserves prior results unless cleanup throws or rejects, with native continuation ordering',async()=>{
  const base=new URL('./lexical-callable-fixtures/computed-finally/',import.meta.url),entry='./entry.mjs'
  const compile=source=>lowerLinkedModuleEnvelope(compileStaticGraph(source,entry,{asyncDag:'computed-aggregate-dag'}))
  const port={exportRead:{module:entry,export:'latest',type:'number',cell:entry+':latest'}}
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/computed-finally')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const [fixture,value] of [['fulfilled',13],['retained',43],['rejected',42],['thrown',44],['anyreject',42]]){
      const source=Object.fromEntries(['entry','owner','sibling'].map(id=>['./'+id+'.mjs',readFileSync(new URL(fixture+'/'+id+'.mjs',base),'utf8')]))
      const envelope=compile(source),descriptor=describeLinkedModuleCapability(envelope)
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());)steps.push(step)
      const cleanup=steps.find(r=>r.transitions.some(t=>t[0]==='computed-finally'))
      assert.ok(cleanup)
      assert.deepEqual(cleanup.signals.map(s=>s.value.value),[9])
      assert.equal(cleanup.after.cells.find(c=>c.id==='./owner.mjs:result').contents.kind,'uninitialized')
      assert.deepEqual(steps.filter(r=>r.job.kind.startsWith('computed-finally-')).map(r=>r.job.kind),
        fixture==='thrown'?[]:['computed-finally-thunk','computed-finally-adopt','computed-finally-forward'])
      const result=machine.result(),native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace:result.trace.map(([,v])=>v),latest:result.output.value},native)
      assert.equal(result.output.value,value)
      assert.equal(steps.filter(r=>r.job.kind==='computed-any-catch').length,fixture==='anyreject'?1:0)
      assert.deepEqual(await RPC(http('https://fixture.invalid/computed-finally')).run({descriptor,envelope},port),result)
      const length=Math.min(17,steps.length), replay=replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
        prefix:JSON.parse(JSON.stringify(steps.slice(0,length)))},port)
      assert.deepEqual(replay.snapshot,steps[length-1].after)
      assert.deepEqual(replay.next,steps[length]??null)
      if(fixture==='rejected')assert.throws(()=>compile({...source,'./owner.mjs':source['./owner.mjs'].replace('Promise.reject(42)','unmodeled(42)')}),
        /Expected/)
    }
  }finally{globalThis.fetch=saved}
})

test('intrinsic Promise executors run privately and synchronously before the first owned reaction',async()=>{
  const base=new URL('./lexical-callable-fixtures/computed-executor/',import.meta.url),entry='./entry.mjs'
  const compile=source=>lowerLinkedModuleEnvelope(compileStaticGraph(source,entry,{asyncDag:'computed-aggregate-dag'}))
  const port={exportRead:{module:entry,export:'latest',type:'number',cell:entry+':latest'}}
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/computed-executor')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const [fixture,value] of [['fulfilled',8],['before',42],['reject',43],['any',21]]){
      const source=Object.fromEntries(['entry','owner','sibling'].map(id=>['./'+id+'.mjs',readFileSync(new URL(fixture+'/'+id+'.mjs',base),'utf8')]))
      const envelope=compile(source),descriptor=describeLinkedModuleCapability(envelope)
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());)steps.push(step)
      const initial=steps[0]
      assert.deepEqual(initial.signals.map(s=>s.value.value),
        fixture==='fulfilled'||fixture==='reject'?[1,3,4,5,2]:[1,3,5,2])
      assert.deepEqual(initial.transitions.filter(t=>t[0]==='computed-executor-settle').map(t=>t.slice(2)),
        [[0,fixture==='fulfilled',fixture==='fulfilled'?7:fixture==='reject'?43:42],[1,true,20]])
      assert.deepEqual(initial.after.queue.map(job=>job.kind),['computed-aggregate-then','computed-aggregate-then','then'])
      assert.equal(initial.after.cells.find(c=>c.id==='./owner.mjs:result').contents.kind,'uninitialized')
      const result=machine.result(),native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace:result.trace.map(([,v])=>v),latest:result.output.value},native)
      assert.equal(result.output.value,value)
      const forged=structuredClone(envelope)
      forged.modules.find(m=>m.url==='./owner.mjs').steps.find(op=>op[0]==='promise-computed-aggregate-bind')[2][0][1]=[['observe',3]]
      assert.throws(()=>createLinkedModuleStepper(forged),/Invalid linked computed aggregate binding/)
      assert.deepEqual(await RPC(http('https://fixture.invalid/computed-executor')).run({descriptor,envelope},port),result)
      assert.deepEqual(replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
        prefix:JSON.parse(JSON.stringify(steps))},port).result,result)
      assert.throws(()=>compile({...source,'./owner.mjs':source['./owner.mjs'].replace('observe(3)','observe(resolve)')}),
        /Expected scalar or owned this.value/)
      assert.throws(()=>compile({...source,'./owner.mjs':source['./owner.mjs'].replace('observe(3)','observe(this.value)')}),
        /Expected an immediately settling private Promise executor/)
    }
  }finally{globalThis.fetch=saved}
})

test('private async function returns owned thenable: synchronous Get, queued call, then caller continuation',async()=>{
  const base=new URL('./lexical-callable-fixtures/computed-async-return/',import.meta.url),entry='./entry.mjs'
  const compile=source=>lowerLinkedModuleEnvelope(compileStaticGraph(source,entry,{asyncDag:'computed-aggregate-dag'}))
  const port={exportRead:{module:entry,export:'latest',type:'number',cell:entry+':latest'}}
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/computed-async-return')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const [fixture,value] of [['fulfilled',8],['rejection',42],['recovered',43],['getthrow',46]]){
      const source=Object.fromEntries(['entry','owner','sibling'].map(id=>['./'+id+'.mjs',readFileSync(new URL(fixture+'/'+id+'.mjs',base),'utf8')]))
      const envelope=compile(source),descriptor=describeLinkedModuleCapability(envelope)
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());)steps.push(step)
      const start=steps[0]
      assert.deepEqual(start.signals.map(s=>s.value.value),[1,3,5,2])
      assert.deepEqual(start.transitions.filter(r=>r[0].startsWith('computed-async')||r[0]==='get-owned-async-return-then').map(r=>r[0]),
        ['computed-async-start','computed-async-return','get-owned-async-return-then',...(fixture==='getthrow'?['computed-async-reject-get']:[])])
      assert.equal(start.after.cells.find(c=>c.id==='./owner.mjs:result').contents.kind,'uninitialized')
      assert.equal(steps.filter(r=>r.job.kind==='computed-async-return-adopt').length,fixture==='getthrow'?0:1)
      if(fixture!=='getthrow'){
        assert.equal(steps[1].job.kind,'computed-async-return-adopt')
        assert.deepEqual(steps[1].signals.map(s=>s.value.value),[7])
        assert.equal(steps[1].after.cells.find(c=>c.id==='./owner.mjs:result').contents.kind,'uninitialized')
      }
      const result=machine.result(),native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace:result.trace.map(([,v])=>v),latest:result.output.value},native)
      assert.equal(result.output.value,value)
      assert.deepEqual(await RPC(http('https://fixture.invalid/computed-async-return')).run({descriptor,envelope},port),result)
      assert.deepEqual(replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
        prefix:JSON.parse(JSON.stringify(steps))},port).result,result)
      assert.throws(()=>compile({...source,'./owner.mjs':source['./owner.mjs'].replace('return {','return await {')}),
        /Expected an actual returned owned thenable/)
      assert.throws(()=>createLinkedModuleStepper(envelope,{fixtureReplies:[]}),/does not admit fixture replies/)
    }
  }finally{globalThis.fetch=saved}
})

test('return await keeps local async catch alive; bare return adopts after leaving it',async()=>{
  const base=new URL('./lexical-callable-fixtures/computed-return-await/',import.meta.url),entry='./entry.mjs'
  const compile=source=>lowerLinkedModuleEnvelope(compileStaticGraph(source,entry,{asyncDag:'computed-aggregate-dag'}))
  const port={exportRead:{module:entry,export:'latest',type:'number',cell:entry+':latest'}}
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  const saved=globalThis.fetch
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/computed-return-await')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    for(const [fixture,value] of [['bare',42],['awaited',44],['bareful',8],['awaitful',8],['getter',48]]){
      const source=Object.fromEntries(['entry','owner','sibling'].map(id=>['./'+id+'.mjs',readFileSync(new URL(fixture+'/'+id+'.mjs',base),'utf8')]))
      const envelope=compile(source),descriptor=describeLinkedModuleCapability(envelope)
      const machine=createLinkedModuleStepper(envelope,port),steps=[]
      for(let step;(step=machine.step());)steps.push(step)
      const result=machine.result(),awaited=!fixture.startsWith('bare')
      assert.deepEqual(steps[0].signals.map(s=>s.value.value),[1,3,5,2])
      assert.equal(steps.filter(r=>r.job.kind==='computed-async-return-adopt').length,fixture==='getter'?0:1)
      const resumes=steps.filter(r=>r.job.kind==='computed-async-return-resume')
      assert.equal(resumes.length,awaited?1:0)
      assert.deepEqual(steps[0].after.records.find(r=>r.id==='./owner.mjs').computedAsyncCatch,
        awaited?[{inputIndex:0,phase:'await-return'}]:undefined)
      if(awaited){
        assert.equal(resumes[0].after.records.find(r=>r.id==='./owner.mjs').computedAsyncCatch,undefined)
        assert.equal(resumes[0].after.cells.find(c=>c.id==='./owner.mjs:result').contents.kind,'uninitialized')
        assert.deepEqual(resumes[0].signals.map(s=>s.value.value),fixture==='awaitful'?[]:[14])
      }
      assert.equal(result.trace.filter(([,v])=>v===14).length,['awaited','getter'].includes(fixture)?1:0)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base)),fixture],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace:result.trace.map(([,v])=>v),latest:result.output.value},native)
      assert.equal(result.output.value,value)
      assert.deepEqual(await RPC(http('https://fixture.invalid/computed-return-await')).run({descriptor,envelope},port),result)
      assert.deepEqual(replayLinkedModulePrefix(envelope,{format:linkedReplayWitnessFormat,envelope,
        prefix:JSON.parse(JSON.stringify(steps))},port).result,result)
      assert.throws(()=>compile({...source,'./owner.mjs':source['./owner.mjs'].replace('error + 1','other + 1')}),
        /Expected bounded caught scalar plus literal/)
    }
  }finally{globalThis.fetch=saved}
})

test('mixed bare and awaited async returns retain distinct owned phase cells in one computed graph',async()=>{
  const base=new URL('./lexical-callable-fixtures/mixed-async-promise-phases/',import.meta.url),entry='./entry.mjs'
  const source=Object.fromEntries(['entry','owner','sibling'].map(id=>['./'+id+'.mjs',readFileSync(new URL(id+'.mjs',base),'utf8')]))
  const port={exportRead:{module:entry,export:'latest',type:'number',cell:entry+':latest'}}
  const envelope=lowerLinkedModuleEnvelope(compileStaticGraph(source,entry,{asyncDag:'computed-aggregate-dag'}))
  const machine=createLinkedModuleStepper(envelope,port),steps=[]
  for(let step;(step=machine.step());)steps.push(step)
  const first=steps[0],adoptions=steps.filter(r=>r.job.kind==='computed-async-return-adopt'),resume=steps.find(r=>r.job.kind==='computed-async-return-resume')
  assert.deepEqual(first.signals.map(s=>s.value.value),[1,3,5,30,50,2])
  assert.deepEqual(first.after.records.find(r=>r.id==='./owner.mjs').computedAsyncCatch,[{inputIndex:1,phase:'await-return'}])
  assert.deepEqual(adoptions.map(s=>[s.job.inputIndex,s.signals[0].value.value]),[[0,7],[1,70]])
  assert.equal(resume.job.inputIndex,1)
  assert.deepEqual(resume.signals.map(s=>s.value.value),[54])
  assert.equal(resume.after.records.find(r=>r.id==='./owner.mjs').computedAsyncCatch,undefined)
  const result=machine.result(),native=JSON.parse(execFileSync('node',['--max-old-space-size=32',fileURLToPath(new URL('native.mjs',base))],
    {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
  assert.deepEqual({trace:result.trace.map(([,v])=>v),latest:result.output.value},native)
  assert.deepEqual(machine.snapshot().records.find(r=>r.id==='./owner.mjs').computedAggregate.slots,
    [{fulfilled:false,payload:42},{fulfilled:true,payload:54}])
  const descriptor=describeLinkedModuleCapability(envelope), saved=globalThis.fetch
  class Endpoint extends RpcTarget {run(request,options){return runLinkedModuleDispatch(request,options)}}
  globalThis.fetch=(url,init)=>{
    assert.equal(String(url),'https://fixture.invalid/mixed-async-promise-phases')
    return newHttpBatchRpcResponse(new Request(url,init),new Endpoint())
  }
  try{
    assert.deepEqual(await RPC(http('https://fixture.invalid/mixed-async-promise-phases')).run({descriptor,envelope},port),result)
    const witness={format:linkedReplayWitnessFormat,envelope,prefix:JSON.parse(JSON.stringify(steps))}
    assert.deepEqual(replayLinkedModulePrefix(envelope,witness,port).result,result)
    witness.prefix.find(r=>r.job.kind==='computed-async-return-adopt').job.inputIndex=1
    assert.throws(()=>replayLinkedModulePrefix(envelope,witness,port),/prefix mismatch/)
  }finally{globalThis.fetch=saved}
})
