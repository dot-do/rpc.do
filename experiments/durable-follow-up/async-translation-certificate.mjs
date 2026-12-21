import { groundTagFields } from './ground-scalar-tag.mjs'
import { projectAsyncTranslationSourceWithScope, projectAsyncTranslationTarget } from './async-translation-witness.mjs'

export const asyncOwnedCertificateFormat = 'portable-async-owned-certificate/1'
const claim = 'one-local-await-fulfill-integer-or-reject/1'
const kind = 'portable-linked-module-namespace-graph/2'
const need = (ok, why = 'rule mismatch') => { if (!ok) throw Error('Async owned certificate ' + why) }
function properties(value, keys, plain = true) {
  const fields = groundTagFields(value, keys, { plain, enumerable: plain })
  need(fields, 'expected inert proof data')
  return fields
}
function object(value, keys) {
  const fields = properties(value, keys)
  return Object.fromEntries(keys.map(key => [key, fields[key].value]))
}
function tuple(value, count) {
  const keys = Array.from({ length: count }, (_, i) => String(i))
  const fields = properties(value, [...keys, 'length'], false)
  need(Array.isArray(value) && fields.length.value === count, 'proof vector length mismatch')
  return keys.map(key => fields[key].value)
}
function equals(value, expected) {
  return tuple(value, expected.length).every((v, index) => Object.is(v, expected[index]))
}

const proposalRules = Object.freeze({
  Formal: 'read-formal', AwaitBinding: 'read-bound-reply', Decimal: 'number', Sum: 'add-ltr', LessThan: 'less-ltr', Select: 'choose-lazy',
})
function propose(a, b) {
  need(a.children.length === b.children.length, 'proof arity mismatch')
  return { rule: proposalRules[a.kind], span: a.span, operand: b.path, immediate: a.value,
    premises: a.children.map((x, i) => propose(x, b.children[i])) }
}

export function createAsyncOwnedCertificate(source, envelope, ids) {
  const a = projectAsyncTranslationSourceWithScope(source, ids), b = projectAsyncTranslationTarget(envelope, ids)
  const point = [b.owner, ids.module + ':' + ids.closure, b.continuation.entry]
  const packet = { format: asyncOwnedCertificateFormat, claim, module: ids.module, factory: ids.factory, closure: ids.closure, result: ids.result,
    bindings: [[a.capture, a.bindingSpans.capture, [0, 2, 1]], [a.argument, a.bindingSpans.argument, [0, 2, 2, 1]],
      [a.reply, a.bindingSpans.reply, [0, 2, 2, 2]]], values: [a.seed, a.initial, a.actual],
    sequence: [
      { rule: 'open-owned-await', span: a.await.span, operand: [0, 2, 3], point },
      { rule: 'resume-owned-await', span: a.resume.span, point, reply: a.reply, proof: propose(a.expression, b.expression) },
      { rule: 'caller-write-after-return', span: a.caller.span, instruction: b.callerInstruction, cell: b.cell },
    ] }
  verifyAsyncOwnedCertificate(source, envelope, ids, packet)
  return packet
}

export function verifyAsyncOwnedCertificate(source, envelope, ids, certificate) {
  const packet = object(certificate, ['format', 'claim', 'module', 'factory', 'closure', 'result', 'bindings', 'values', 'sequence'])
  need(packet.format === asyncOwnedCertificateFormat && packet.claim === claim && envelope?.format === kind &&
    ['module', 'factory', 'closure', 'result'].every(key => packet[key] === ids[key]), 'artifact, selector or claim mismatch')
  const a = projectAsyncTranslationSourceWithScope(source, ids), b = projectAsyncTranslationTarget(envelope, ids)
  need(['capture', 'argument', 'reply', 'seed', 'initial', 'actual'].every(field => Object.is(a[field], b[field])) &&
    equals(packet.values, [a.seed, a.initial, a.actual]), 'source or target binding/value correspondence mismatch')
  const [captureBinder, formalBinder, replyBinder] = tuple(packet.bindings, 3)
  function binding(term, slot, target) {
    const [name, span, operand] = tuple(term, 3)
    need(name === a[slot] && equals(span, a.bindingSpans[slot]) && equals(operand, target), 'lexical binding anchor mismatch')
  }
  binding(captureBinder, 'capture', [0, 2, 1])
  binding(formalBinder, 'argument', [0, 2, 2, 1])
  binding(replyBinder, 'reply', [0, 2, 2, 2])

  // Verifier consumes ordered rule evidence, not a second emitter. The
  // selected target grammar identifies this direct profile's only site.
  const [open, resume, write] = tuple(packet.sequence, 3)
  const defer = object(open, ['rule', 'span', 'operand', 'point'])
  const after = object(resume, ['rule', 'span', 'point', 'reply', 'proof'])
  const caller = object(write, ['rule', 'span', 'instruction', 'cell'])
  const graph = b.continuation, site = graph.sites[0]
  const point = [b.owner, ids.module + ':' + ids.closure, graph.entry]
  need(graph.family === 'direct-closure' && graph.version === 1 && graph.budget === 1 &&
    graph.maximumHandlerDepth === 0 && graph.sites.length === 1 && graph.entry === b.fixture && site.id === graph.entry &&
    site.successors.length === 1 && site.successors[0] === null, 'target is not a single closed continuation')
  need(defer.rule === 'open-owned-await' && equals(defer.span, a.await.span) && equals(defer.operand, [0, 2, 3]) &&
    equals(defer.point, point), 'await owner/location mismatch')
  need(after.rule === 'resume-owned-await' && equals(after.span, a.resume.span) && equals(after.point, point) &&
    after.reply === a.reply, 'resume owner/location or reply mismatch')
  const lexical = { argument: a.argument, reply: after.reply }

  let checked = 0
  const uses = new Set()
  function prove(left, right, proof, depth) {
    need(depth <= 4 && ++checked <= 15, 'expression proof bounds exceeded')
    const term = object(proof, ['rule', 'span', 'operand', 'immediate', 'premises'])
    need(equals(term.span, left.span) && equals(term.operand, right.path) &&
      Object.is(term.immediate, left.value), 'expression anchor or immediate mismatch')
    const premises = tuple(term.premises, left.children.length)
    const step = i => prove(left.children[i], right.children[i], premises[i], depth + 1)
    function form(sourceRule, targetRule, type, n, immediate = null) {
      need(left.kind === sourceRule && right.op === targetRule && left.type === type && right.type === type &&
        Object.is(right.value, immediate) && premises.length === n && right.children.length === n, 'expression rule mismatch')
      return type
    }
    if (term.rule === 'read-formal') {
      need(left.value === lexical.argument, 'formal slot mismatch')
      uses.add('argument')
      return form('Formal', 'read', 'number', 0, 'argument')
    }
    if (term.rule === 'read-bound-reply') {
      need(left.value === lexical.reply, 'awaited slot mismatch')
      uses.add('reply')
      return form('AwaitBinding', 'read', 'number', 0, 'reply')
    }
    if (term.rule === 'number') return form('Decimal', 'number', 'number', 0, left.value)
    if (term.rule === 'add-ltr' || term.rule === 'less-ltr') {
      const add = term.rule === 'add-ltr', type = form(add ? 'Sum' : 'LessThan', add ? 'add' : 'less', add ? 'number' : 'boolean', 2)
      need(step(0) === 'number' && step(1) === 'number', 'ordered binary premises mismatch')
      return type
    }
    if (term.rule === 'choose-lazy') {
      const type = form('Select', 'choose', 'number', 3)
      need(step(0) === 'boolean' && step(1) === 'number' && step(2) === 'number', 'ordered conditional premises mismatch')
      return type
    }
    need(false, 'unknown expression rule')
  }

  need(prove(a.expression, b.expression, after.proof, 0) === 'number' && uses.size === 2, 'resume must return a Number')
  need(caller.rule === 'caller-write-after-return' && equals(caller.span, a.caller.span) &&
    caller.instruction === b.callerInstruction && caller.cell === b.cell, 'caller publication mismatch')
  return { format: asyncOwnedCertificateFormat, claim, checked, location: { owner: b.owner, closure: point[1], site: graph.entry },
    scope: { capture: a.capture, formal: lexical.argument, reply: lexical.reply },
    write: { cell: b.cell, instruction: b.callerInstruction } }
}
