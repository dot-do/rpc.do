import { groundTagFields } from './ground-scalar-tag.mjs'
import {
  projectOrdinaryTranslationSourceWithBinders, projectOrdinaryTranslationTarget,
} from './ordinary-translation-witness.mjs'

export const ordinaryPureCertificateFormat = 'portable-ordinary-pure-certificate/1'
const claim = 'one-argument-f64-small-integer/1'
const fail = message => { throw Error('Ordinary pure certificate ' + message) }
const need = (value, message = 'rule mismatch') => { if (!value) fail(message) }
const exact = (left, right) => Object.is(left, right)

// Untrusted proof terms are inert own data. A consumer may pass JSON-decoded
// terms without trusting their rule names, indexes, immediates, or claim.
const values = (record, keys) => {
  const fields = groundTagFields(record, keys)
  need(fields, 'invalid proof term data')
  return Object.fromEntries(keys.map(key => [key, fields[key].value]))
}
function vector(array, expected) {
  const keys = Array.from({ length: expected }, (_, i) => String(i))
  const fields = groundTagFields(array, [...keys, 'length'], { plain: false, enumerable: false })
  need(Array.isArray(array) && fields && fields.length.value === expected, 'invalid proof vector')
  return keys.map(key => fields[key].value)
}
const anchor = (candidate, actual) => vector(candidate, actual.length).every((value, i) => exact(value, actual[i]))

// Proposal construction only. The verifier below does not call this emitter
// or the row/witness comparison in ordinary-translation-witness.mjs.
const proposalRules = Object.freeze({
  ConstantBody: 'bind-const', Decimal: 'literal', Formal: 'formal', ScopedRead: 'read-const',
  Sum: 'add-ltr', LessThan: 'less-ltr', Select: 'select-lazy',
})
function propose(source, target) {
  const rule = proposalRules[source.rule]
  need(typeof rule === 'string' && source.children.length === target.children.length, 'unsupported pure grammar')
  return { rule, span: source.span, operand: target.path, datum: source.value,
    premises: source.children.map((child, index) => propose(child, target.children[index])) }
}

export function createOrdinaryPureCertificate(source, envelope, selector) {
  const left = projectOrdinaryTranslationSourceWithBinders(source, selector)
  const right = projectOrdinaryTranslationTarget(envelope, selector)
  const certificate = { format: ordinaryPureCertificateFormat, claim, module: selector.module, binding: selector.binding,
    instruction: right.instruction, formal: left.argument, proof: propose(left.tree, right.tree) }
  verifyOrdinaryPureCertificate(source, envelope, selector, certificate)
  return certificate
}

export function verifyOrdinaryPureCertificate(source, envelope, selector, certificate) {
  const packet = values(certificate, ['format', 'claim', 'module', 'binding', 'instruction', 'formal', 'proof'])
  need(packet.format === ordinaryPureCertificateFormat && packet.claim === claim && packet.module === selector.module &&
    packet.binding === selector.binding, 'selector or claim mismatch')
  const left = projectOrdinaryTranslationSourceWithBinders(source, selector)
  const right = projectOrdinaryTranslationTarget(envelope, selector)
  need(packet.instruction === right.instruction && packet.formal === left.argument, 'definition or formal mismatch')

  let checked = 0
  // Return the conclusion type only after the rule and every ordered premise
  // have both independently projected trees as evidence. env is lexical, not
  // a runtime valuation. This function never calls either evaluator.
  function prove(source, target, proof, env, depth) {
    need(depth <= 6 && ++checked <= 20, 'proof bounds exceeded')
    const term = values(proof, ['rule', 'span', 'operand', 'datum', 'premises'])
    need(anchor(term.span, source.span) && anchor(term.operand, target.path), 'source or operand anchor mismatch')
    const leaves = vector(term.premises, source.children.length)
    need(leaves.length === target.children.length && exact(term.datum, source.value), 'premise or immediate mismatch')
    function step(i, scope = env) {
      return prove(source.children[i], target.children[i], leaves[i], scope, depth + 1)
    }
    function form(sourceRule, targetOp, type, count) {
      need(source.rule === sourceRule && target.op === targetOp && source.type === type &&
        target.type === type && leaves.length === count)
      return type
    }
    switch (term.rule) {
      case 'bind-const': {
        const type = form('ConstantBody', 'let', 'number', 2)
        need(depth === 0 && env.local === undefined && source.value === target.value &&
          source.value !== env.formal && step(0) === 'number', 'initializer/binding mismatch')
        need(step(1, { ...env, local: source.value }) === 'number', 'body scope mismatch')
        return type
      }
      case 'literal':
        need(exact(source.value, target.value), 'numeric literal mismatch')
        return form('Decimal', 'number', 'number', 0)
      case 'formal':
        need(source.value === env.formal && target.value === null, 'formal slot mismatch')
        return form('Formal', 'argument', 'number', 0)
      case 'read-const':
        need(env.local !== undefined && source.value === env.local && target.value === env.local, 'scoped slot mismatch')
        return form('ScopedRead', 'local', 'number', 0)
      case 'add-ltr':
      case 'less-ltr': {
        const add = term.rule === 'add-ltr'
        const type = form(add ? 'Sum' : 'LessThan', add ? 'add' : 'less', add ? 'number' : 'boolean', 2)
        need(step(0) === 'number' && step(1) === 'number', 'ordered binary premise mismatch')
        return type
      }
      case 'select-lazy': {
        const type = form('Select', 'choose', 'number', 3)
        need(step(0) === 'boolean' && step(1) === 'number' && step(2) === 'number', 'ordered conditional premise mismatch')
        return type
      }
      default: fail('unknown inductive rule')
    }
  }
  need(prove(left.tree, right.tree, packet.proof, { formal: left.argument, local: undefined }, 0) === 'number',
    'unexpected conclusion')
  return { format: ordinaryPureCertificateFormat, claim, checked }
}
