import ts from 'typescript'
import { groundTagFields } from './ground-scalar-tag.mjs'
import { compileNamespaceSourceMapping } from './linked-source-manifest.mjs'
import { projectOrdinaryTranslationSource } from './ordinary-translation-witness.mjs'
import { createOrdinaryPureCertificate, verifyOrdinaryPureCertificate, createOrdinaryAbruptCertificate, verifyOrdinaryAbruptCertificate } from './ordinary-translation-certificate.mjs'

export const inlineOrdinaryDiagnosticFormat = 'inline-graphdl-ordinary-diagnostic/1'
export const inlineAbruptDiagnosticFormat = 'inline-graphdl-abrupt-diagnostic/1'
const entry = './entry.mjs', binding = 'choose', choose = entry + ':' + binding, latest = entry + ':latest'
const selector = Object.freeze({ module: entry, binding })
const harness = '\nobserve(choose(0))\nexport const latest = choose(3)\n'
const check = (condition, why) => { if (!condition) throw Error('Inline GraphDL diagnostic ' + why) }

function fields(value, keys) {
  const found = groundTagFields(value, keys)
  check(found, 'expected closed plain data shape')
  return Object.fromEntries(keys.map(key => [key, found[key].value]))
}
function array(value, size) {
  const keys = Array.from({ length: size }, (_, i) => String(i))
  const found = groundTagFields(value, [...keys, 'length'], { plain: false, enumerable: false })
  check(Array.isArray(value) && found && found.length.value === size, 'unexpected target vector')
  return keys.map(key => found[key].value)
}
function exact(value, expected) {
  return Array.isArray(expected) ?
    array(value, expected.length).every((v, i) => exact(v, expected[i])) : Object.is(value, expected)
}

function extract(yaml, chosen, { parse, readSource }) {
  check(typeof yaml === 'string' && yaml.length <= 8192, 'invalid inert YAML text')
  const requested = fields(chosen, ['entry', 'functionName'])
  check(requested.entry === entry && requested.functionName === binding, 'unsupported entry or function selector')
  // Injected dependencies are the same trusted local YAML parser and paired
  // primitives readSource as the original experiment. The document cannot
  // choose either dependency and is never plugged into an evaluator.
  const document = parse(yaml, { version: '1.2', strict: true, uniqueKeys: true, maxAliasCount: 0 })
  const { Function: declared } = fields(document, ['Function'])
  const { name, implementation } = fields(declared, ['name', 'implementation'])
  const declaredCode = fields(implementation, ['language', 'source'])
  const normalizedSource = readSource(document)
  check(name === binding && declaredCode.language === 'typescript' && normalizedSource === declaredCode.source &&
    typeof normalizedSource === 'string' && normalizedSource.length <= 4096, 'unsupported declaration or source language')

  // GraphDL supplied code is compatible TypeScript source, not arbitrary TS
  // syntax: the existing pure certificate already states its JS-subset
  // grammar. The frontend cannot author any other executable entry steps.
  const parsed = ts.createSourceFile(entry, normalizedSource, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS)
  check(parsed.parseDiagnostics.length === 0 && parsed.statements.length === 1 &&
    ts.isVariableStatement(parsed.statements[0]), 'expected exactly one inline declaration')
  const source = normalizedSource + harness
  projectOrdinaryTranslationSource(source, selector)
  return { normalizedSource, source }
}

function checkHarness(envelope) {
  const top = fields(envelope, ['format', 'entry', 'modules'])
  check(top.format === 'portable-linked-module-namespace-graph/2' && top.entry === entry, 'unexpected target format or entry')
  const [only] = array(top.modules, 1)
  const module = fields(only, ['url', 'requests', 'cells', 'aliases', 'namespaces', 'exports', 'steps'])
  check(module.url === entry && exact(module.requests, []) && exact(module.aliases, []) && exact(module.namespaces, []) &&
    exact(module.cells, [[choose, false], [latest, false]]) && exact(module.exports, [['latest', latest]]), 'unexpected target scope')
  const [definition, observe, write] = array(module.steps, 3)
  const [op, cell] = array(definition, 3)
  check(op === 'eval-default-callable' && cell === choose &&
    exact(observe, ['observe', ['call-recursive', choose, 0]]) &&
    exact(write, ['init', latest, ['call-recursive', choose, 3]]), 'unexpected linked caller harness')
}

function derive(yaml, chosen, reader, abrupt) {
  const { normalizedSource, source } = extract(yaml, chosen, reader)
  const { envelope } = compileNamespaceSourceMapping({ [entry]: source }, entry)
  checkHarness(envelope)
  return { format: abrupt ? inlineAbruptDiagnosticFormat : inlineOrdinaryDiagnosticFormat, normalizedSource, envelope,
    certificate: (abrupt ? createOrdinaryAbruptCertificate : createOrdinaryPureCertificate)(source, envelope, selector) }
}

function verify(yaml, chosen, reader, diagnostic, abrupt) {
  const { normalizedSource, source } = extract(yaml, chosen, reader)
  const saved = fields(diagnostic, ['format', 'normalizedSource', 'envelope', 'certificate'])
  check(saved.format === (abrupt ? inlineAbruptDiagnosticFormat : inlineOrdinaryDiagnosticFormat) && saved.normalizedSource === normalizedSource, 'normalized source identity mismatch')
  checkHarness(saved.envelope)
  // Verify the supplied exact artifact, without compiling another plan or
  // executing either body. The caller may separately exercise the local runner.
  return (abrupt ? verifyOrdinaryAbruptCertificate : verifyOrdinaryPureCertificate)(source, saved.envelope, selector, saved.certificate)
}

export const deriveInlineOrdinaryDiagnostic = (yaml, chosen, reader) => derive(yaml, chosen, reader, false)
export const verifyInlineOrdinaryDiagnostic = (yaml, chosen, reader, diagnostic) => verify(yaml, chosen, reader, diagnostic, false)
export const deriveInlineAbruptDiagnostic = (yaml, chosen, reader) => derive(yaml, chosen, reader, true)
export const verifyInlineAbruptDiagnostic = (yaml, chosen, reader, diagnostic) => verify(yaml, chosen, reader, diagnostic, true)
