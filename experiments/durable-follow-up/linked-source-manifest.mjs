import { closureStageBindings } from './closure-transition.mjs'
import { compileStaticGraph } from './static-esm-graph.mjs'
import { describeLinkedModuleCapability, lowerLinkedModuleEnvelope, exactRecord } from './linked-module-envelope.mjs'

export const linkedSourceMappingFormat = 'portable-namespace-source-sites/1'
const check = (ok, why) => { if (!ok) throw Error(why) }

export function compileNamespaceSourceMapping(sources, entry) {
  const orderedSources = Object.fromEntries(Object.entries(sources).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
  const graph = compileStaticGraph(orderedSources, entry, { namespaceGraph: true, sourceSites: true })
  const envelope = lowerLinkedModuleEnvelope(graph)
  const info = describeLinkedModuleCapability(envelope)
  const modules = new Map(envelope.modules.map((module) => [module.url, module]))
  const sites = graph.sourceSites.map((site) => {
    const { module, kind, importIndex, instruction } = site
    if (kind === 'json-import') {
      const [owner, target, attribute, binding] = envelope.host?.imports[importIndex] ?? []
      check(module === owner && attribute === 'json', 'Source site lost linked JSON import')
      return { ...site, target, attribute, binding }
    }
    const op = modules.get(module)?.steps[instruction]
    if (kind === 'await') {
      check(op?.[0] === 'pause' && (!info.namespaceFeatures.owners || info.namespaceFeatures.owners.includes(module)),
        'Source site lost linked await owner')
      return { ...site, owner: module }
    }
    if (kind === 'async-closure-call') {
      check(op?.[0] === 'async-closure-write', 'Source site lost linked async closure call')
      return { ...site, cell: op[1], closure: op[2], ...(op.length === 4 ? { argument: op[3] } : {}) }
    }
    if (kind === 'factory-create' && op?.[2]?.[2]?.[0] === 'nested-finally-program') {
      const [, argument, body, local, [initializer, pending], , outer, inner] = op[2][2]
      return { ...site, cell: op[1], parameter: op[2][1], completion: {
        argument, local, initializer: structuredClone(initializer), pending: structuredClone(pending),
        handlers: structuredClone([outer, inner]), sites: [[1, body], [2, inner[1]], [3, outer[1]]],
      } }
    }
    if (kind === 'factory-create' && ['catch-return-program', 'catch-finally-program', 'nested-handler-program'].includes(op?.[2]?.[2]?.[0])) {
      const [, argument, body, local, [initializer, pending], , handler, cleanup] = op[2][2]
      return { ...site, cell: op[1], parameter: op[2][1], completion: {
        argument, local, initializer: structuredClone(initializer), pending: structuredClone(pending),
        handler: structuredClone(handler), ...(cleanup ? { cleanup: structuredClone(cleanup) } : {}),
        sites: op[2][2][0] === 'nested-handler-program' ? [[1, body], [2, cleanup[1]], [3, handler[2]]] :
          [[1, body], [2, handler[2]], ...(cleanup ? [[3, cleanup[1]]] : [])],
      } }
    }
    if (kind === 'factory-create' && op?.[2]?.[2]?.[0] === 'return-cleanup-program') {
      const [, argument, body, local, [initializer, pending], , cleanup] = op[2][2]
      return { ...site, cell: op[1], parameter: op[2][1], completion: {
        argument, local, initializer: structuredClone(initializer), pending: structuredClone(pending),
        cleanup: structuredClone(cleanup), sites: [[1, body], [2, cleanup[1]]],
      } }
    }
    if (kind === 'factory-create' && ['nested-reply-call', 'retained-reply-call'].includes(op?.[2]?.[2]?.[0])) {
      const [_, argument, reply, nested, nextReply] = op[2][2]
      return { ...site, cell: op[1], parameter: op[2][1], captureWrite: { operation: 'add', nested, captures: reply, argument, ...(nextReply ? { nextReply } : {}) } }
    }
    if (kind === 'bounded-recursion' || kind === 'ordinary-callable') return { ...site, cell: op[1], body: op[2] }
    if (kind === 'closure-choice') {
      const [_, selector, threshold, whenTrue, whenFalse] = op[2]
      return { ...site, cell: op[1], selector, threshold, whenTrue, whenFalse }
    }
    if (kind === 'factory-create' || kind === 'factory-call') {
      check(op?.[0] === 'eval-default-callable' && op[2]?.[0] === kind, 'Source site lost linked factory operation')
      return { ...site, cell: op[1], ...(kind === 'factory-create' ? { parameter: op[2][1], ...(op[2].length >= 3 ? { captureWrite: { operation: 'add', ...(Array.isArray(op[2][2]) ? { fromArgument: op[2][2][1], ...(op[2][2].length >= 3 ? { fromAwaitBinding: op[2][2][2], ...(op[2][2][0] === 'numeric-expression' ? { expression: structuredClone(op[2][2][3]) } : ['local-program', 'suspended-local-program', 'staged-local-program', 'branch-local-program', 'join-branch-local-program', 'loop-local-program', 'loop-finally-program', 'cleanup-local-program'].includes(op[2][2][0]) ? { ...(op[2][2][0] !== 'local-program' ? { initialized: 'before-await' } : {}), local: op[2][2][3], statements: structuredClone(op[2][2][4]), expression: structuredClone(op[2][2][5]), ...(['branch-local-program', 'join-branch-local-program'].includes(op[2][2][0]) ?
        { branch: structuredClone(op[2][2][6]), maximumOccurrences: op[2][2].length === 8 ? 3 : 2,
          ...(op[2][2].length === 8 ? { sites: [[1, op[2][2][2]], [2, op[2][2][6][2]], [3, op[2][2][7]]] } : {}) } :
        op[2][2][0] === 'cleanup-local-program' ? {
          cleanup: structuredClone(op[2][2][6]), sites: [[1, op[2][2][2]], [2, op[2][2][6][1]]] } :
        op[2][2][0] === 'loop-finally-program' ? { sites: [[1, op[2][2][2]], [2, op[2][2][6][4]]], repeat: structuredClone(op[2][2][6]) } :
        op[2][2][0] === 'loop-local-program' ? { site: 1, repeat: structuredClone(op[2][2][6]) } : op[2][2].length === 7 ? { intermediate: structuredClone(op[2][2][6]), occurrences: closureStageBindings(op[2][2]).length + 1 } : {}) } : {}) } : {}) } : { delta: op[2][2] }) } } : {}), ...(op[2].length === 4 ? { awaitedFixture: op[2][3] } : {}) } : { factory: op[2][1] }) }
    }
    if (kind === 'callable-capture') {
      check(op?.[0] === 'eval-default-callable' && op[2]?.[0] === 'capture', 'Source site lost linked lexical capture')
      return { ...site, cell: op[1], capture: op[2][1] }
    }
    if (kind === 'callable-write') {
      check(op?.[0] === 'write-default-callable', 'Source site lost linked callable write')
      return { ...site, cell: op[1] }
    }
    if (kind === 'callable-call') {
      const route = info.namespaceFeatures.callableRoutes?.find((item) => item.module === module && item.instruction === instruction)
      check(route, 'Source site lost linked callable operation')
      return { ...site, cell: route.cell, result: route.result }
    }
    check(kind === 'json-read', 'Unsupported source site kind')
    const operand = op?.[0] === 'observe' ? op[1] : op?.[2]
    const request = envelope.host?.imports.find(([owner, , , binding]) => owner === module && binding === operand?.[1])
    check(operand?.[0] === 'json-count' && request, 'Source site lost linked JSON read')
    return { ...site, target: request[1], binding: request[3] }
  }).sort((a, b) => a.module < b.module ? -1 : a.module > b.module ? 1 : a.start - b.start)
  return { envelope, manifest: { format: linkedSourceMappingFormat, entry, capability: info.capability, sites } }
}

export function verifyNamespaceSourceMapping(sources, entry, candidate) {
  check(candidate && Object.keys(candidate).sort().join() === 'envelope,manifest', 'Invalid source mapping pair')
  // Rebuild from caller-selected input, not from claimed coordinates.
  // This verifies compiler correspondence only, not origin or authority.
  const expected = compileNamespaceSourceMapping(sources, entry)
  check(exactRecord(expected.envelope, candidate.envelope), 'Source mapping linked envelope mismatch')
  check(exactRecord(expected.manifest, candidate.manifest), 'Source mapping site mismatch')
  return expected.manifest
}
