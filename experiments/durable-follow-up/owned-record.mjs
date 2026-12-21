import { readResolvedOwnedDescriptor } from './owned-ordinary-get.mjs'
import { lowerOwnedAsyncGenerator, lowerOwnedAsyncPulse } from './owned-async-generator-lowering.mjs'
import { lowerOwnedGenerator } from './owned-generator-lowering.mjs'
import { lowerOwnedIterator } from './owned-iterator-lowering.mjs'
import { advanceArrayCursor, drainArrayCursor } from './portable-array-cursor.mjs'
import { reduceOwnedArrayLength } from './owned-array-length.mjs'
import { validateAndApplyOwnedDataDescriptor } from './owned-data-descriptor.mjs'
import { createOwnedPropertyKeys, ownedSymbolBinding, propertyKeyIndex, ordinaryOwnPropertyKeys, ownArrayIndex } from './owned-property-key.mjs'
import ts from 'typescript'
import { ownedExpressionValue, reduceOwnedMemberCall } from './owned-member-call.mjs'
import { addOrdinaryNumbers, isBoundedExpressionBody, runBoundedOrdinaryCall } from './bounded-recursion.mjs'

export const ownedRecordGraphFormat = 'portable-esm-owned-record/1'
export const ownedQueuedAsyncTapesGraphFormat = 'portable-esm-owned-record/32'
export const ownedQueuedAsyncGraphFormat = 'portable-esm-owned-record/31'
export const ownedAsyncCompletionGraphFormat = 'portable-esm-owned-record/30'
export const ownedAsyncGeneratorGraphFormat = 'portable-esm-owned-record/29'
export const ownedGeneratorDirectGraphFormat = 'portable-esm-owned-record/28'
export const ownedGeneratorIteratorGraphFormat = 'portable-esm-owned-record/27'
export const ownedIteratorGraphFormat = 'portable-esm-owned-record/26'
export const ownedArrayForOfGraphFormat = 'portable-esm-owned-record/25'
export const ownedRecordArrayBindingGraphFormat = 'portable-esm-owned-record/24'
export const ownedMultiResumeClassArrayGraphFormat = 'portable-esm-owned-class-array-composition/6'
export const ownedResumableClassArrayGraphFormat = 'portable-esm-owned-class-array-composition/5'
export const ownedImportedConstructorGraphFormat = 'portable-esm-owned-class-array-composition/4'
export const ownedIntrinsicClassArrayCompositionGraphFormat = 'portable-esm-owned-class-array-composition/3'
export const ownedLocalClassArrayCompositionGraphFormat = 'portable-esm-owned-class-array-composition/2'
export const ownedClassArrayCompositionGraphFormat = 'portable-esm-owned-class-array-composition/1'
export const ownedRecordArrayDefaultsGraphFormat = 'portable-esm-owned-record/23'
export const ownedRecordArraySpreadGraphFormat = 'portable-esm-owned-record/22'
export const ownedRecordArrayGraphFormat = 'portable-esm-owned-record/21'
export const ownedRecordIntegrityGraphFormat = 'portable-esm-owned-record/20'
export const ownedRecordDescriptorGraphFormat = 'portable-esm-owned-record/19'
export const ownedRecordOwnKeysGraphFormat = 'portable-esm-owned-record/18'
export const ownedRecordKeyGraphFormat = 'portable-esm-owned-record/17'
export const ownedRecordDerivedPrivateGraphFormat = 'portable-esm-owned-record/16'
export const ownedRecordPrivateGraphFormat = 'portable-esm-owned-record/15'
export const ownedRecordSuperGraphFormat = 'portable-esm-owned-record/14'
export const ownedRecordDerivedGraphFormat = 'portable-esm-owned-record/13'
export const ownedRecordClassGraphFormat = 'portable-esm-owned-record/12'
export const ownedRecordUpdateGraphFormat = 'portable-esm-owned-record/11'
export const ownedRecordSetterGraphFormat = 'portable-esm-owned-record/10'
export const ownedRecordAccessorGraphFormat = 'portable-esm-owned-record/9'
export const ownedRecordPrototypeGraphFormat = 'portable-esm-owned-record/8'
export const ownedRecordArgumentGraphFormat = 'portable-esm-owned-record/7'
export const ownedRecordMethodGraphFormat = 'portable-esm-owned-record/6'
export const ownedRecordOrdinaryGraphFormat = 'portable-esm-owned-record/5'
export const ownedRecordCallableGraphFormat = 'portable-esm-owned-record/4'
export const ownedRecordNestedGraphFormat = 'portable-esm-owned-record/3'
export const ownedRecordAliasGraphFormat = 'portable-esm-owned-record/2'
export const ownedRecordName = name => typeof name === 'string' && /^[A-Za-z][A-Za-z0-9]{0,23}$/.test(name) &&
  !['observe', 'pause', 'arguments', 'eval', 'undefined'].includes(name)
const dangerous = new Set(['__proto__', 'prototype', 'constructor', 'toString', 'valueOf', 'hasOwnProperty',
  'isPrototypeOf', 'propertyIsEnumerable', 'toLocaleString', '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__'])
const validString = value => typeof value === 'string' && /^[A-Za-z0-9_]{1,24}$/.test(value) && !dangerous.has(value)
const validNumber = value => Number.isInteger(value) && value >= 0 && value <= 9999 && !Object.is(value, -0)
export const ownedPrivateName = name => typeof name === 'string' && /^#[A-Za-z][A-Za-z0-9]{0,23}$/.test(name) && name !== '#constructor'
export const ownedRecordKey = value => validNumber(value) || validString(value)
export function addOwnedNumbers(left, right) {
  if (!validNumber(left) || !validNumber(right)) throw TypeError('Owned compound operands must be bounded numbers')
  const value = addOrdinaryNumbers(left, right)
  if (!validNumber(value)) throw RangeError('Owned compound result exceeds numeric profile')
  return value
}
export const validOwnedActuals = args => Array.isArray(args) && args.length >= 1 && args.length <= 2 &&
  Array.from(args).every(validNumber)
export const hasOwnedArrayDefaults = body => body?.[2] === 'owned-default-pair'
export const validOwnedDefaultActuals = args => Array.isArray(args) && args.length <= 2 &&
  Array.from({length: args.length}, (_, i) => Object.hasOwn(args, i) && (args[i] === undefined || validNumber(args[i]))).every(Boolean)
export function validOwnedOrdinary(body, method = false, superTarget = null, privateName = null, defaults = false) {
  const pair = defaults && hasOwnedArrayDefaults(body)
  if (!Array.isArray(body) || !(pair || body.length === 2 || body.length === 3 && body[2] === 2)) return false
  let count = 0
  function permitted(node, depth = 0, inSuperActual = false) {
    if (!Array.isArray(node) || depth > 6 || ++count > 24) return false
    const [tag, a, b, c] = node
    if (tag === 'arguments-length') return pair && node.length === 1
    if (tag === 'argument') return node.length === 1
    if (tag === 'parameter' || tag === 'number') return node.length === 2 && validNumber(a)
    if (tag === 'owned-read' || method && tag === 'receiver-read') return node.length === 2 && ownedRecordKey(a)
    if (tag === 'private-read') return tuple(node, 2) && privateName !== null && a === privateName
    if (tag === 'super-call') return !inSuperActual && tuple(node, 3) && ownedRecordKey(a) &&
      Array.isArray(b) && b.length >= 1 && b.length <= 2 && superTarget?.(a, b.length) &&
      Array.from(b).every(child => permitted(child, depth + 1, true))
    if (tag === 'add' || tag === 'less') return node.length === 3 && permitted(a, depth + 1, inSuperActual) && permitted(b, depth + 1, inSuperActual)
    if (tag === 'choose') return node.length === 4 && [a, b, c].every(child => permitted(child, depth + 1, inSuperActual))
    return false
  }
  return permitted(body[1]) && isBoundedExpressionBody(body, (key, op) => op === 'private-read' ? privateName !== null && key === privateName : (op === 'owned-read' || method) && ownedRecordKey(key), false, superTarget, pair)
}
export function validOwnedGetter(body) {
  if (!tuple(body, 2) || body[0] !== 'bounded-ordinary-expression') return false
  let count = 0
  function check(node, depth = 0, control = false) {
    if (!Array.isArray(node) || depth > 6 || ++count > 24) return false
    const [tag, a, b, c] = node, expression = x => check(x, depth + 1)
    if (tag === 'number') return tuple(node, 2) && validNumber(a)
    if (tag === 'receiver-read') return tuple(node, 2) && ownedRecordKey(a)
    if (tag === 'add' || tag === 'less') return tuple(node, 3) && expression(a) && expression(b)
    if (tag === 'choose') return tuple(node, 4) && expression(a) && expression(b) && expression(c)
    if (control && tag === 'throw-number') return tuple(node, 2) && expression(a)
    if (control && tag === 'block') return tuple(node, 3) && tuple(a, 2) && a[0] === 'observe-value' &&
      expression(a[1]) && check(b, depth + 1, true)
    return false
  }
  return check(body[1], 0, true) && isBoundedExpressionBody(body, (key, op) => op === 'receiver-read' && ownedRecordKey(key), true)
}
export function runOwnedGetter(body, id, read, observe) {
  if (!validOwnedGetter(body)) throw Error('Invalid owned getter program')
  const result = runBoundedOrdinaryCall(id, body, () => { throw Error('External call outside owned getter profile') },
    [], 1, { arity: 0, validActuals: a => tuple(a, 0), validKey: (key, op) => op === 'receiver-read' && ownedRecordKey(key),
      read, onObserve: observe })
  if (!result.completion && !validNumber(result.result)) throw new TypeError('Owned getter result outside numeric profile')
  return result
}
export function validOwnedSetter(body, privateName = null) {
  if (!tuple(body, 2) || body[0] !== 'bounded-ordinary-expression') return false
  const [op, write, finish] = body[1] ?? []
  if (op !== 'block' || !tuple(body[1], 3) || !tuple(write, 3) || (privateName === null ? write[0] !== 'receiver-set' || !ownedRecordKey(write[1]) :
    write[0] !== 'private-set' || write[1] !== privateName)) return false
  let count = 0
  function expression(node, depth = 0) {
    if (!Array.isArray(node) || depth > 4 || ++count > 20) return false
    const [tag, a, b] = node
    if (tag === 'argument') return tuple(node, 1)
    if (tag === 'number') return tuple(node, 2) && validNumber(a)
    if (tag === 'receiver-read') return tuple(node, 2) && ownedRecordKey(a)
    return tag === 'add' && tuple(node, 3) && expression(a, depth + 1) && expression(b, depth + 1)
  }
  return expression(write[2]) && (expression(finish) ||
    tuple(finish, 2) && finish[0] === 'throw-number' && expression(finish[1])) &&
    isBoundedExpressionBody(body, (key, op) => op === 'private-set' ? privateName !== null && key === privateName :
      ['receiver-read', 'receiver-set'].includes(op) && ownedRecordKey(key), true)
}
export function runOwnedReceiverWriter(body, id, value, read, write, privateName = null) {
  if (!validOwnedSetter(body, privateName) || !validNumber(value)) throw Error('Invalid bounded owned setter call')
  return runBoundedOrdinaryCall(id, body, () => { throw Error('External call outside owned setter profile') },
    value, 1, { arity: 1, accessor: true, validActuals: validNumber,
      validKey: (key, op) => op === 'private-set' ? privateName !== null && key === privateName :
          ['receiver-read', 'receiver-set'].includes(op) && ownedRecordKey(key), read, write })
}
export const runOwnedSetter = runOwnedReceiverWriter
export const ownedClassPrototypeKey = id => id + '#owned-class-prototype'
export function validOwnedClass(constructor, methods) {
  return validOwnedSetter(constructor) && validOwnedClassMethods(methods)
}
export function validOwnedPrivateClass(constructor, methods, field) {
  return ownedPrivateName(field) && validOwnedSetter(constructor, field) && validOwnedClassMethods(methods, null, field)
}
function validOwnedClassMethods(methods, superTarget = null, privateName = null) {
  return Array.isArray(methods) && methods.length >= 1 && methods.length <= 3 &&
    Array.from(methods).every(row => tuple(row, 2) && ownedRecordKey(row[0]) && row[0] !== 'constructor' &&
      validOwnedOrdinary(row[1], true, superTarget, privateName)) && new Set(methods.map(([name]) => name)).size === methods.length
}
function validOwnedSuperArgument(body) {
  if (!tuple(body, 2) || !isBoundedExpressionBody(body)) return false
  let count = 0
  function check(node, depth = 0) {
    if (depth > 4 || ++count > 12 || !Array.isArray(node)) return false
    const [tag, a, b] = node
    if (tag === 'argument') return tuple(node, 1)
    if (tag === 'number') return tuple(node, 2) && validNumber(a)
    return tag === 'add' && tuple(node, 3) && check(a, depth + 1) && check(b, depth + 1)
  }
  return check(body[1])
}
export function validOwnedDerived(constructor, methods, superTarget = null, field = null) {
  return Array.isArray(constructor) && constructor.length >= 1 && constructor.length <= 2 &&
    Array.from(constructor).every(op => tuple(op, 2) && (op[0] === 'super' ? validOwnedSuperArgument(op[1]) :
      op[0] === 'write' && validOwnedSetter(op[1], field))) && constructor.filter(op => op[0] === 'super').length === 1 &&
    (field === null || ownedPrivateName(field) && constructor.some(op => op[0] === 'write')) &&
    validOwnedClassMethods(methods, superTarget, field)
}
export function runOwnedSuperArgument(body, id, actual) {
  if (!validOwnedSuperArgument(body) || !validNumber(actual)) throw Error('Invalid bounded super argument')
  const { result } = runBoundedOrdinaryCall(id, body, () => { throw Error('Call outside bounded super argument') },
    actual, 1, { arity: 1, validActuals: validNumber })
  if (!validNumber(result)) throw RangeError('Super argument exceeds numeric profile')
  return result
}
export function createOwnedMethodBindings() {
  const methods = new Map(), prototypes = new Map(), references = new Map()
  const root = owner => references.get(owner) ?? owner
  const slot = (owner, key) => JSON.stringify([owner, ownedSymbolBinding(key) ? key : propertyKeyIndex(key)])
  function chain(owner) {
    const seen = new Set()
    for (let next = root(owner); next !== undefined; next = prototypes.get(next)) {
      if (seen.has(next) || seen.size > 3) return null
      seen.add(next)
    }
    return [...seen]
  }
  return {
    alias: (alias, owner) => references.set(alias, root(owner)),
    prototype: (owner, parent) => {
      const prior = chain(parent)
      if (!prior || prior.includes(root(owner)) || prior.length >= 4) return false
      prototypes.set(root(owner), root(parent))
      return true
    },
    install: (owner, key, arity) => methods.set(slot(root(owner), key), arity),
    arity(owner, key) {
      for (const ref of chain(owner) ?? []) {
        const size = methods.get(slot(ref, key))
        if (size !== undefined) return size
      }
    },
  }
}
// Numeric argument expressions may sequence a ref-valued assignment only
// in a discarded position. IDs are resolved/checked independently at each
// source/linked boundary, and never supplied by actual runtime arguments.
export function validOwnedArgumentTree(root, scope) {
  let count = 0
  function check(node, depth, discard = false) {
    if (!Array.isArray(node) || depth > 4 || ++count > 12) return false
    const [tag, a, b, c] = node
    if (tag === 'number') return tuple(node, 2) && validNumber(a)
    if (tag === 'argument-read') return tuple(node, 3) && (ownedRecordKey(b) || scope.symbol?.(b)) && scope.read(a)
    if (tag === 'argument-read-path') return tuple(node, 3) && ownedRecordPath(b) && scope.read(a)
    if (tag === 'argument-assign-method') return discard && tuple(node, 4) && (ownedRecordKey(b) || scope.symbol?.(b)) && scope.assign(a, b, c)
    if (tag === 'argument-set-symbol') return discard && tuple(node, 3) && scope.assignSymbol?.(a, b)
    if (tag === 'argument-sequence') return tuple(node, 3) && check(a, depth + 1, true) && check(b, depth + 1, discard)
    return false
  }
  return check(root, 0)
}
export function mapOwnedArgumentTree(node, resolve) {
  const [tag, a, b, c] = node
  if (tag === 'argument-set-symbol') return [tag, resolve(a), resolve(b)]
  const key = ownedSymbolBinding(b) ? [b[0], resolve(b[1])] : Array.isArray(b) ? [...b] : b
  if (tag === 'argument-read' || tag === 'argument-read-path') return [tag, resolve(a), key]
  if (tag === 'argument-assign-method') return [tag, resolve(a), key, resolve(c)]
  if (tag === 'argument-sequence') return [tag, mapOwnedArgumentTree(a, resolve), mapOwnedArgumentTree(b, resolve)]
  return [...node]
}
export function executeOwnedArgumentTree([tag, a, b, c], scope) {
  if (tag === 'number') return ownedExpressionValue(a)
  if (tag === 'argument-read' || tag === 'argument-read-path') return scope.read(a, b)
  if (tag === 'argument-assign-method') return scope.assign(a, b, c)
  if (tag === 'argument-set-symbol') return scope.assignSymbol(a, b)
  if (tag !== 'argument-sequence') throw Error('Unknown admitted argument operation')
  const left = executeOwnedArgumentTree(a, scope)
  return left.kind === 'throw' ? left : executeOwnedArgumentTree(b, scope)
}
export const ownedArity = body => body?.[2] === 2 || hasOwnedArrayDefaults(body) ? 2 : 1
const check = (ok, reason = 'Unsupported owned record syntax') => { if (!ok) throw Error(reason) }
const tuple = (a, n) => Array.isArray(a) && a.length === n &&
  Array.from({ length: n }, (_, i) => i).every(i => Object.hasOwn(a, i))
export const ownedArrayBound = 16
export function validOwnedArrayElements(elements, allowSpread = () => false) {
  return Array.isArray(elements) && elements.length <= ownedArrayBound && Array.from(elements).every(el =>
    validOwnedScalarLiteral(el) || tuple(el, 2) && el[0] === 'owned-array-spread' && allowSpread(el[1]) || tuple(el, 1) && ['hole', 'owned-undefined'].includes(el[0]))
}
export function validOwnedArrayPattern(pattern, target) {
  if (!Array.isArray(pattern) || pattern.length < 1 || pattern.length > 8) return false
  const bound = new Set(), scalar = new Set()
  for (const [i, entry] of pattern.entries()) {
    if (tuple(entry, 1) && entry[0] === 'elision') continue
    if (!Array.isArray(entry)) return false
    const [tag, id, value] = entry
    if (bound.has(id) || !target(id, tag)) return false
    if (tag === 'rest') {
      if (!tuple(entry, 2) || i !== pattern.length - 1) return false
    } else if (tag === 'bind') {
      if (!tuple(entry, 2)) return false
    } else if (tag === 'default') {
      if (!tuple(entry, 3) || !(validOwnedScalarLiteral(value) ||
        tuple(value, 3) && value[0] === 'prior-number-add' && scalar.has(value[1]) && validNumber(value[2]))) return false
    } else return false
    bound.add(id)
    if (tag !== 'rest') scalar.add(id)
  }
  return bound.size > 0
}
// Structural grammar checked at source linking and again at the receiver.
export function validOwnedForOfBody(body, array, custom = false) {
  let fuel = 16
  const key = k => k === 'length' || (Number.isInteger(k) && k >= 0 && k < ownedArrayBound ||
    typeof k === 'string' && ownArrayIndex(k) !== null && ownArrayIndex(k) < ownedArrayBound)
  const value = v => validOwnedScalarLiteral(v) || tuple(v, 1) && ['iteration-value','owned-undefined'].includes(v[0]) ||
    tuple(v, 3) && v[0] === 'owned-property' && array(v[1]) && key(v[2])
  const block = (statements, depth) => depth <= 2 && Array.isArray(statements) && statements.length <= 8 &&
    Array.from(statements).every(stmt => {
      if (--fuel < 0 || !Array.isArray(stmt)) return false
      const [tag, a, b, c, d] = stmt
      if (tag === 'break' || tag === 'continue') return tuple(stmt, 1)
      if (tag === 'observe') return tuple(stmt, 2) && value(a)
      if (custom && tag === 'throw') return tuple(stmt, 2) && a?.[0] === 'number' && validOwnedScalarLiteral(a)
      if (tag === 'set') return tuple(stmt, 4) && array(a) && key(b) && value(c)
      return tag === 'if-equal' && tuple(stmt, 5) && value(a) && value(b) && block(c, depth + 1) && block(d, depth + 1)
    })
  return block(body, 0)
}

function lowerOwnedForOf(stmt, custom, generator, asyncGenerator) {
  const decl = stmt.initializer
  check((!stmt.awaitModifier || asyncGenerator) && ts.isVariableDeclarationList(decl) &&
    (decl.flags & ts.NodeFlags.BlockScoped) === ts.NodeFlags.Const && decl.declarations.length === 1,
    'Expected one const binding in owned for-of')
  const binding = decl.declarations[0]
  check(!binding.initializer && !binding.type && !binding.exclamationToken, 'Invalid owned for-of binding')
  const name = identifier(binding.name), expression = stmt.expression
  let from = plainCall(expression) && generator ? ['generator-call', identifier(expression.expression),
    expression.arguments.length === 1 && numeric(expression.arguments[0]) ? Number(expression.arguments[0].text) : null] :
    identifier(expression)
  check(!Array.isArray(from) || from[2] !== null, 'Expected one bounded owned generator input')
  check(name !== (Array.isArray(from) ? from[1] : from), 'Owned for-of head does not admit lexical TDZ shadowing')
  const term = node => {
    const n = unwrap(node), primitive = literal(n)
    if (named(n, name)) return ['iteration-value']
    if (named(n, 'undefined')) return ['owned-undefined']
    if (primitive) return primitive[0] === 'string' ? ['owned-string', primitive[1]] : primitive
    const ref = literalMember(n)
    check(ref && ref[0] !== name, 'Expected owned for-of scalar expression')
    return ['owned-property', ...ref]
  }
  const block = (node, depth = 0) => {
    check(depth <= 2, 'Owned for-of block depth exceeded')
    return (ts.isBlock(node) ? node.statements : [node]).map(st => {
      if (ts.isBreakStatement(st) || ts.isContinueStatement(st)) {
        check(!st.label, 'Owned for-of does not admit labelled control')
        return [ts.isBreakStatement(st) ? 'break' : 'continue']
      }
      if (ts.isIfStatement(st)) {
        const c = unwrap(st.expression)
        check(ts.isBinaryExpression(c) && c.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken,
          'Expected owned for-of strict equality')
        return ['if-equal', term(c.left), term(c.right), block(st.thenStatement, depth + 1),
          st.elseStatement ? block(st.elseStatement, depth + 1) : []]
      }
      if (custom && ts.isThrowStatement(st)) return ['throw', term(st.expression)]
      check(ts.isExpressionStatement(st), 'Unsupported owned for-of body statement')
      const e = unwrap(st.expression)
      if (plainCall(e) && named(e.expression, 'observe') && e.arguments.length === 1) return ['observe', term(e.arguments[0])]
      const ref = ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.EqualsToken && literalMember(e.left)
      check(ref && ref[0] !== name, 'Expected owned for-of array assignment')
      return ['set', ...ref, term(e.right)]
    })
  }
  const body = block(stmt.statement)
  check(validOwnedForOfBody(body, ownedRecordName, custom), 'Invalid bounded owned for-of body')
  return [stmt.awaitModifier ? 'owned-for-await' : 'owned-for-of', from, body]
}
export const ownedDataFlags = ['configurable', 'enumerable', 'writable']
export function validOwnedDescriptor(entries) {
  return Array.isArray(entries) && entries.length <= 4 && Array.from(entries).every((pair, index) =>
    tuple(pair, 2) && (index === 0 || entries[index - 1][0] < pair[0]) &&
    (ownedDataFlags.includes(pair[0]) ? typeof pair[1] === 'boolean' : pair[0] === 'value' &&
      (validOwnedScalarLiteral(pair[1]) || tuple(pair[1], 1) && pair[1][0] === 'owned-undefined')))
}
function lowerOwnedKey(node, keys) {
  const key = literal(node)?.[1]
  if (ownedRecordKey(key)) return key
  if (node && ts.isIdentifier(node) && keys?.has(node.text)) return ['owned-symbol-key', node.text]
  throw Error('Invalid bounded descriptor key')
}
function lowerOwnedDescriptor(node) {
  check(node && ts.isObjectLiteralExpression(node) && node.properties.length <= 4, 'Expected bounded data descriptor')
  const entries = node.properties.map(prop => {
    check(ts.isPropertyAssignment(prop) && ts.isIdentifier(prop.name), 'Expected literal data descriptor attributes')
    const name = prop.name.text, value = prop.initializer
    if (ownedDataFlags.includes(name)) {
      check([ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword].includes(value.kind), 'Expected Boolean descriptor attribute')
      return [name, value.kind === ts.SyntaxKind.TrueKeyword]
    }
    check(name === 'value', 'Unsupported owned descriptor attribute')
    const data = literal(value)
    if (data) return [name, data[0] === 'string' ? ['owned-string', data[1]] : data]
    check(named(value, 'undefined'), 'Expected bounded owned descriptor value')
    return [name, ['owned-undefined']]
  }).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
  check(validOwnedDescriptor(entries), 'Invalid bounded data descriptor')
  return entries
}
const numeric = node => node && ts.isNumericLiteral(node) && /^(0|[1-9][0-9]{0,3})$/.test(node.getText()) && validNumber(Number(node.text))
const named = (node, name) => node && ts.isIdentifier(node) && node.text === name
const plainCall = node => node && ts.isCallExpression(node) && !node.questionDotToken && !node.typeArguments
const emptyObject = node => node && ts.isObjectLiteralExpression(node) && node.properties.length === 0
const path = name => typeof name === 'string' && /^\.\/[a-z][a-z0-9]{0,23}\.m?js$/.test(name)
const unwrap = node => ts.isParenthesizedExpression(node) ? node.expression : node
function identifier(node) {
  check(node && ts.isIdentifier(node) && ownedRecordName(node.text), 'Invalid owned record identifier')
  return node.text
}
function literal(node) {
  if (numeric(node)) return ['number', Number(node.text)]
  if (node && ts.isStringLiteral(node) && validString(node.text)) return ['string', node.text]
  return null
}
function member(node) {
  if (node && ts.isPropertyAccessExpression(node) && !node.questionDotToken)
    return [identifier(node.expression), ['string', node.name.text]]
  if (node && ts.isElementAccessExpression(node) && !node.questionDotToken)
    return [identifier(node.expression), node.argumentExpression]
  return null
}
export function validOwnedScalarLiteral(op) {
  return tuple(op, 2) && (op[0] === 'number' && validNumber(op[1]) || op[0] === 'owned-string' && validString(op[1]))
}
export function validOwnedProgram(body, nested = false) {
  let nodes = 0
  function valid(node, depth = 0, definite = false) {
    if (depth > 3 || ++nodes > 32 || !Array.isArray(node)) return false
    if (validOwnedScalarLiteral(node)) return true
    if (nested && tuple(node, 1) && node[0] === 'owned-undefined') return !definite
    // A property read can be absent; do not let that value introduce
    // implicit ToPropertyKey coercion. A nested assignment can be a key
    // only if its result is structurally known to be a bounded scalar.
    if (node[0] === 'get') return !definite && tuple(node, 2) && valid(node[1], depth + 1, true)
    return node[0] === 'set' && tuple(node, 3) && valid(node[1], depth + 1, true) &&
      valid(node[2], depth + 1, definite)
  }
  function statements(body, depth) {
    return Array.isArray(body) && body.length >= 1 && body.length <= 8 && Array.from(body).every(row =>
      Array.isArray(row) && (row[0] === 'set' ? valid(row) : row[0] === 'child'
        ? nested && depth < 2 && ++nodes <= 32 && tuple(row, 4) && ownedRecordKey(row[1]) &&
          ['existing', 'ensure'].includes(row[2]) && statements(row[3], depth + 1)
        : tuple(row, 2) && row[0] === 'note' && valid(row[1])))
  }
  return statements(body, 0)
}
function lowerIife(expression, nested = false, parent = null, depth = 0) {
  if (!plainCall(expression)) return null
  const fn = unwrap(expression.expression)
  if (!(ts.isFunctionExpression(fn) || ts.isArrowFunction(fn))) return null
  check(depth <= 2, 'Owned child nesting exceeds depth')
  check(!fn.name && !fn.asteriskToken && !fn.modifiers?.length && !fn.typeParameters && !fn.type &&
    fn.parameters.length === 1 && ts.isBlock(fn.body) && expression.arguments.length === 1, 'Invalid owned lexical record call')
  const [parameter] = fn.parameters, alias = identifier(parameter.name)
  check(!parameter.modifiers?.length && !parameter.dotDotDotToken && !parameter.questionToken && !parameter.initializer && !parameter.type)
  const supplied = expression.arguments[0]
  let binding, mode, childKey
  const literalMember = (node, owner) => {
    const ref = member(node)
    const key = ref && (Array.isArray(ref[1]) ? ref[1] : literal(ref[1]))
    return ref?.[0] === owner && key && ownedRecordKey(key[1]) ? key[1] : undefined
  }
  if (parent) {
    const implicit = ts.isBinaryExpression(supplied) && supplied.operatorToken.kind === ts.SyntaxKind.EqualsToken
    if (implicit) check(parent.local && named(supplied.left, parent.local) && !parent.used, 'Invalid nested lexical temporary')
    const argument = implicit ? supplied.right : supplied
    const ensure = ts.isBinaryExpression(argument) && argument.operatorToken.kind === ts.SyntaxKind.BarBarToken
    if (ensure) {
      childKey = literalMember(argument.left, parent.alias)
      const fallback = unwrap(argument.right)
      check(ts.isBinaryExpression(fallback) && fallback.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        emptyObject(fallback.right) && String(literalMember(fallback.left, parent.alias)) === String(childKey),
      'Invalid owned child fallback')
    } else childKey = literalMember(argument, parent.alias)
    check(childKey !== undefined, 'Invalid owned child path')
    if (implicit) parent.used = true
    mode = ensure ? 'ensure' : 'existing'
  } else if (ts.isIdentifier(supplied)) {
    binding = identifier(supplied)
    mode = 'existing'
  } else {
    const fallback = ts.isBinaryExpression(supplied) && supplied.operatorToken.kind === ts.SyntaxKind.BarBarToken && unwrap(supplied.right)
    check(fallback && ts.isBinaryExpression(fallback) && fallback.operatorToken.kind === ts.SyntaxKind.EqualsToken && emptyObject(fallback.right),
      'Expected existing record or self-initializing owned fallback')
    binding = identifier(supplied.left)
    check(named(fallback.left, binding), 'Owned record fallback cannot assign another binding')
    mode = 'ensure'
  }
  function key(operand, depth) {
    if (Array.isArray(operand)) {
      check(validString(operand[1]), 'Invalid owned property key')
      return ['owned-string', operand[1]]
    }
    return lower(operand, depth + 1)
  }
  function lower(node, depth = 0) {
    check(depth <= 3, 'Owned record expression exceeds depth')
    const scalar = literal(node)
    if (scalar) return scalar[0] === 'string' ? ['owned-string', scalar[1]] : scalar
    if (nested && named(node, 'undefined')) return ['owned-undefined']
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const ref = member(node.left)
      check(ref?.[0] === alias, 'Record mutation must target the lexical argument')
      return ['set', key(ref[1], depth), lower(node.right, depth + 1)]
    }
    const ref = member(node)
    check(ref?.[0] === alias, 'Record expression must be scoped to the lexical argument')
    return ['get', key(ref[1], depth)]
  }
  const context = { alias, local: null, used: false }
  const body = fn.body.statements.flatMap((stmt, i) => {
    if (nested && i === 0 && ts.isVariableStatement(stmt)) {
      const list = stmt.declarationList, [d] = list.declarations
      check(!stmt.modifiers?.length && (list.flags & ts.NodeFlags.BlockScoped) === ts.NodeFlags.Let && list.declarations.length === 1 &&
        !d.initializer && !d.type && !d.exclamationToken, 'Invalid nested lexical temporary declaration')
      context.local = identifier(d.name)
      check(context.local !== alias, 'Nested lexical temporary shadows parent')
      return []
    }
    check(ts.isExpressionStatement(stmt), 'Unsupported owned lexical record statement')
    const e = stmt.expression
    const child = nested ? lowerIife(e, true, context, depth + 1) : null
    if (child) return [child]
    return [plainCall(e) && named(e.expression, 'observe') && e.arguments.length === 1 ? ['note', lower(e.arguments[0])] : lower(e)]
  })
  check(!context.local || context.used, 'Unused nested lexical temporary')
  check(validOwnedProgram(body, nested), 'Invalid bounded owned record program')
  return parent ? ['child', childKey, mode, body] : ['owned-record-iife', binding, mode, body]
}
export const ownedRecordPath = steps => Array.isArray(steps) && (tuple(steps, 2) || tuple(steps, 3)) &&
  steps.every(ownedRecordKey)

function literalMember(node, keys = null) {
  const ref = member(node)
  const key = ref && (Array.isArray(ref[1]) ? ref[1][1] : keys && ts.isIdentifier(ref[1]) && keys.has(ref[1].text) ?
    ['owned-symbol-key', ref[1].text] : literal(ref[1])?.[1])
  return ref && (ownedRecordKey(key) || ownedSymbolBinding(key)) ? [ref[0], key] : null
}
function ownedArgument(node, depth = 0, keys = null) {
  check(depth <= 4, 'Owned argument tree exceeds budget')
  if (numeric(node)) return ['number', Number(node.text)]
  if (ts.isParenthesizedExpression(node)) return ownedArgument(node.expression, depth + 1, keys)
  if (ts.isBinaryExpression(node)) {
    if (node.operatorToken.kind === ts.SyntaxKind.CommaToken)
      return ['argument-sequence', ownedArgument(node.left, depth + 1, keys), ownedArgument(node.right, depth + 1, keys)]
    if (node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      if (keys && ts.isIdentifier(node.left) && keys.get(node.left.text) === 'mutable')
        return ['argument-set-symbol', node.left.text, identifier(node.right)]
      const ref = literalMember(node.left, keys)
      check(ref, 'Expected scoped owned argument assignment')
      return ['argument-assign-method', ...ref, identifier(node.right)]
    }
  }
  const computed = keys && literalMember(node, keys)
  if (computed && ownedSymbolBinding(computed[1])) return ['argument-read', ...computed]
  let cursor = node
  const pathKeys = []
  while (ts.isPropertyAccessExpression(cursor) || ts.isElementAccessExpression(cursor)) {
    check(pathKeys.length < 3 && !cursor.questionDotToken, 'Invalid bounded owned argument path')
    const key = ts.isPropertyAccessExpression(cursor) ? cursor.name.text : literal(cursor.argumentExpression)?.[1]
    check(ownedRecordKey(key), 'Invalid bounded owned argument key')
    pathKeys.unshift(key)
    cursor = cursor.expression
  }
  if (pathKeys.length > 1) return ['argument-read-path', identifier(cursor), pathKeys]
  const ref = literalMember(node)
  check(ref, 'Expected bounded owned argument expression')
  return ['argument-read', ...ref]
}
function projection(node, nested = false, callable = false, ordinary = false, method = false, argumentTree = false, setters = false, updates = false, keys = null, ownKeys = false, descriptors = false, integrity = false, arrays = false) {
  if (arrays && plainCall(node) && ts.isPropertyAccessExpression(node.expression) && !node.expression.questionDotToken &&
      named(node.expression.expression, 'Reflect') && named(node.expression.name, 'defineProperty')) {
    check(node.arguments.length === 3, 'Expected bounded Reflect.defineProperty arity')
    const [owner, key, body] = node.arguments
    return ['owned-reflect-define-data', identifier(owner), lowerOwnedKey(key, keys), lowerOwnedDescriptor(body)]
  }
  if (integrity && plainCall(node) && ts.isPropertyAccessExpression(node.expression) && !node.expression.questionDotToken &&
      named(node.expression.expression, 'Object') && named(node.expression.name, 'isExtensible')) {
    check(node.arguments.length === 1, 'Expected bounded isExtensible arity')
    return ['owned-is-extensible', identifier(node.arguments[0])]
  }
  if (descriptors && node && ts.isPropertyAccessExpression(node) && !node.questionDotToken) {
    const query = node.expression
    if (plainCall(query) && ts.isPropertyAccessExpression(query.expression) && !query.expression.questionDotToken &&
        named(query.expression.expression, 'Object') && named(query.expression.name, 'getOwnPropertyDescriptor')) {
      check(query.arguments.length === 2 && ownedDataFlags.includes(node.name.text), 'Expected bounded owned descriptor flag query')
      return ['owned-descriptor-flag', identifier(query.arguments[0]), lowerOwnedKey(query.arguments[1], keys), node.name.text]
    }
  }
  if (ownKeys && node && ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken) {
    const search = node.left, value = node.right
    const call = ts.isElementAccessExpression(search) && !search.questionDotToken && search.expression
    const ref = plainCall(call) && ts.isPropertyAccessExpression(call.expression) && !call.expression.questionDotToken &&
      named(call.expression.expression, 'Reflect') && named(call.expression.name, 'ownKeys')
    check(ref && call.arguments.length === 1 && numeric(search.argumentExpression) && Number(search.argumentExpression.text) < 24,
      'Expected bounded own key position')
    const expected = ts.isStringLiteral(value) && validString(value.text) ? value.text :
      ts.isIdentifier(value) && keys.has(value.text) ? ['owned-symbol-key', value.text] : null
    check(expected !== null, 'Expected owned scalar key comparison')
    return ['owned-key-at-is', identifier(call.arguments[0]), Number(search.argumentExpression.text), expected]
  }
  if (setters && node) {
    const expression = unwrap(node)
    if (ts.isBinaryExpression(expression) && (expression.operatorToken.kind === ts.SyntaxKind.EqualsToken ||
      updates && expression.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken)) {
      const ref = literalMember(expression.left, keys)
      check(ref, 'Expected literal owned setter target')
      return [expression.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken ? 'owned-update-add' : 'owned-set',
        ...ref, projection(expression.right, nested, callable, ordinary, method, argumentTree, false, false, keys)]
    }
  }
  if (callable && plainCall(node)) {
    if (ordinary) {
      const ref = method && literalMember(node.expression, keys)
      if (arrays === 'spread' && node.arguments.some(ts.isSpreadElement)) {
        check(!ref && node.arguments.length <= 2, 'Expected bounded lexical call spread')
        return ['owned-spread-call', identifier(node.expression), node.arguments.map(arg => {
          if (ts.isSpreadElement(arg)) return ['owned-array-spread', identifier(arg.expression)]
          if (numeric(arg)) return ['number', Number(arg.text)]
          const ref = literalMember(arg, keys)
          check(ref, 'Expected numeric literal or owned read alongside spread')
          return ['owned-property', ...ref]
        })]
      }
      if (ref && argumentTree) {
        check(node.arguments.length >= 1 && node.arguments.length <= 2, 'Expected bounded owned argument tuple')
        return ['owned-member-call', ...ref, node.arguments.map(n => ownedArgument(n, 0, keys))]
      }
      const args = node.arguments.map(n => numeric(n) ? Number(n.text) : null)
      check(validOwnedActuals(args), 'Expected bounded numeric ordinary argument tuple')
      return ref ? ['owned-member-call', ...ref, args] : ['owned-call', identifier(node.expression), args]
    }
    const arg = node.arguments.length === 1 && literal(node.arguments[0])
    check(arg?.[0] === 'number', 'Expected single bounded numeric callable argument')
    return ['owned-call', identifier(node.expression), arg[1]]
  }
  const computed = keys && literalMember(node, keys)
  if (computed && ownedSymbolBinding(computed[1])) return ['owned-property', ...computed]
  if (nested && node) {
    let cursor = node
    const keys = []
    while (ts.isPropertyAccessExpression(cursor) || ts.isElementAccessExpression(cursor)) {
      check(keys.length < 3 && !cursor.questionDotToken, 'Invalid owned nested path')
      const key = ts.isPropertyAccessExpression(cursor) ? cursor.name.text : literal(cursor.argumentExpression)?.[1]
      check(ownedRecordKey(key), 'Invalid owned nested key')
      keys.unshift(key)
      cursor = cursor.expression
    }
    if (keys.length > 1) return ['owned-path', identifier(cursor), keys]
  }
  const scalar = literal(node)
  if (scalar) return scalar[0] === 'string' ? ['owned-string', scalar[1]] : scalar
  if (node && ts.isIdentifier(node)) return ['binding', identifier(node)]
  const ref = member(node)
  const literalKey = ref && (Array.isArray(ref[1]) ? ref[1] : literal(ref[1]))
  check(literalKey && ownedRecordKey(literalKey[1]), 'Expected bounded scalar or owned property projection')
  return ['owned-property', ref[0], literalKey[1]]
}

// AST-only front end. This consumes ordinary emitted JS as-is. The subset
// is an owned-record capability, not a recognizer for enum names or maps.
function ownedReceiverProperty(node) {
  if (!(ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) ||
      node.questionDotToken || node.expression.kind !== ts.SyntaxKind.ThisKeyword) return null
  const field = ts.isPropertyAccessExpression(node) ? node.name.text : literal(node.argumentExpression)?.[1]
  check(ownedRecordKey(field), 'Invalid owned receiver field')
  return ['receiver-read', field]
}

function lowerOwnedReceiverWriter(declaration, stmts, name, property, lowerOrdinary, privateName = null) {
  const p = declaration.parameters[0], param = identifier(p.name), assignment = stmts[0]
  const expr = ts.isExpressionStatement(assignment) && assignment.expression
  check(!p.initializer && !p.dotDotDotToken && !p.type && !p.questionToken && !p.modifiers?.length &&
    expr && ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.EqualsToken,
    'Expected exactly one bounded setter receiver write')
  const target = property(expr.left)
  check(target, 'Expected bounded setter own receiver write')
  const lower = node => lowerOrdinary(node, [param], name, property)
  let finish = ['number', 0] // Internal completion value; Set/Construct may discard it.
  if (stmts.length === 2) {
    const last = stmts[1]
    check(ts.isReturnStatement(last) || ts.isThrowStatement(last), 'Expected bounded setter completion')
    if (last.expression) finish = lower(last.expression)
    if (ts.isThrowStatement(last)) finish = ['throw-number', finish]
  }
  const descriptor = ['bounded-ordinary-expression', ['block',
    [target[0] === 'private-read' ? 'private-set' : 'receiver-set', target[1], lower(expr.right)], finish]]
  check(validOwnedSetter(descriptor, privateName), 'Invalid owned setter body')
  return descriptor
}

function lowerOwnedClass(node, name, lowerOrdinary, derived = false, superTarget = null, privateClass = false) {
  check((derived || !node.heritageClauses?.length) && !node.typeParameters && node.members.length >= 2 &&
    node.members.length <= (privateClass ? 5 : 4), 'Only bounded base class declarations are admitted')
  let privateName = null
  if (privateClass) {
    const props = node.members.filter(ts.isPropertyDeclaration)
    check(props.length <= 1, 'Only one private slot is admitted')
    if (props.length) {
      const prop = props[0]
      check(ts.isPrivateIdentifier(prop.name) && ownedPrivateName(prop.name.text) && !prop.initializer &&
        !prop.modifiers?.length && !prop.type && !prop.questionToken && !prop.exclamationToken, 'Invalid owned private field')
      privateName = prop.name.text
    }
  }
  const receiverProperty = expr => {
    if (ts.isPropertyAccessExpression(expr) && ts.isPrivateIdentifier(expr.name)) {
      check(privateName !== null && expr.name.text === privateName &&
        expr.expression.kind === ts.SyntaxKind.ThisKeyword && !expr.questionDotToken, 'Invalid owned private receiver access')
      return ['private-read', privateName]
    }
    return ownedReceiverProperty(expr)
  }
  let constructor
  const methods = []
  for (const member of node.members) {
    if (privateName && ts.isPropertyDeclaration(member)) continue
    check(!member.modifiers?.length && !member.typeParameters && !member.type && !member.asteriskToken &&
      !member.questionToken && member.body && member.parameters?.length >= 1 && member.parameters.length <= 2 &&
      member.parameters.every(param => !param.dotDotDotToken && !param.initializer && !param.questionToken &&
        !param.type && !param.modifiers?.length), 'Invalid bounded class element')
    const stmts = member.body.statements
    if (ts.isConstructorDeclaration(member)) {
      check(!constructor && member.parameters.length === 1 && stmts.length >= 1 && stmts.length <= 2,
        'Expected one bounded base constructor')
      if (derived) {
        const param = identifier(member.parameters[0].name)
        constructor = stmts.map(stmt => {
          const e = ts.isExpressionStatement(stmt) ? stmt.expression : null
          if (plainCall(e) && e.expression.kind === ts.SyntaxKind.SuperKeyword) {
            check(e.arguments.length === 1, 'Expected one bounded super argument')
            return ['super', ['bounded-ordinary-expression', lowerOrdinary(e.arguments[0], [param], name, null)]]
          }
          return ['write', lowerOwnedReceiverWriter(member, [stmt], name, receiverProperty, lowerOrdinary, privateName)]
        })
      } else constructor = lowerOwnedReceiverWriter(member, stmts, name, receiverProperty, lowerOrdinary, privateName)
    } else {
      check(ts.isMethodDeclaration(member) && (ts.isIdentifier(member.name) || ts.isStringLiteral(member.name)) &&
        ownedRecordKey(member.name.text) && stmts.length === 1 && ts.isReturnStatement(stmts[0]) && stmts[0].expression,
        'Expected bounded class prototype method')
      const params = member.parameters.map(param => identifier(param.name))
      check(new Set(params).size === params.length, 'Invalid class method parameters')
      const property = (expr, recurse) => {
        if (superTarget && plainCall(expr) &&
            (ts.isPropertyAccessExpression(expr.expression) || ts.isElementAccessExpression(expr.expression)) &&
            expr.expression.expression.kind === ts.SyntaxKind.SuperKeyword) {
          const call = expr.expression, key = ts.isPropertyAccessExpression(call) ? call.name.text : literal(call.argumentExpression)?.[1]
          check(!call.questionDotToken && ownedRecordKey(key) && superTarget(key, expr.arguments.length),
            'Invalid bounded super method target')
          return ['super-call', key, expr.arguments.map(recurse)]
        }
        return receiverProperty(expr)
      }
      methods.push([member.name.text, ['bounded-ordinary-expression',
        lowerOrdinary(stmts[0].expression, params, name, property), ...(params.length === 2 ? [2] : [])]])
    }
  }
  check((derived ? validOwnedDerived(constructor, methods, superTarget, privateName) : privateName ?
    validOwnedPrivateClass(constructor, methods, privateName) : validOwnedClass(constructor, methods)), 'Invalid bounded class descriptor')
  return privateName ? [constructor, methods, privateName] : [constructor, methods]
}

export function compileOwnedRecordGraph(sources, entry, mode = false, lowerOrdinary = null, lowerIntrinsic = null) {
  if(mode==='class-array-composition'){
    const entries=Object.entries(sources)
    check(path(entry)&&entries.length===2&&entries.some(([url])=>url===entry),'Expected bounded two-module class/array composition')
    return {format:ownedClassArrayCompositionGraphFormat,entry,modules:entries.map(([url,source])=>
      compileOwnedRecordGraph({[url]:source},url,url===entry?'array-spread-defaults':'class',lowerOrdinary).modules[0])}
  }

  const importedConstructor=mode==='class-array-imported-constructor'
  const localComposition=!!lowerIntrinsic||importedConstructor||mode==='class-array-local-composition'
  const multipleTapes = mode === 'owned-async-generator-queue', queuedAsync = multipleTapes || mode === 'owned-async-generator-direct', completingAsync = queuedAsync || mode === 'owned-async-generator-completion', asyncGenerator = completingAsync || mode === 'owned-async-generator', direct = asyncGenerator || mode === 'owned-generator-direct', generator = direct || mode === 'owned-generator-iterator', custom = generator || mode === 'owned-iterator', iteration = custom || mode === 'array-for-of', patternMode = iteration || mode === 'array-binding', defaults = localComposition || patternMode || mode === 'array-spread-defaults', spread = defaults || mode === 'array-spread', arrays = spread ? 'spread' : mode === 'array-exotic', integrity = mode === 'integrity', descriptors = arrays || integrity || mode === 'descriptor', ownKeys = descriptors || mode === 'own-keys', keyed = ownKeys || mode === 'property-key', derivedPrivate = mode === 'derived-private', privateClasses = derivedPrivate || mode === 'private-class', superMethods = derivedPrivate || mode === 'super-method', derivedClasses = superMethods || mode === 'derived-class', classes = localComposition || privateClasses || derivedClasses || mode === 'class', updates = mode === 'compound', setters = keyed || classes || updates || mode === 'setter', accessors = setters || mode === 'accessor', prototypes = accessors || mode === 'prototype', argumentTree = prototypes || mode === 'reference-arguments', method = argumentTree || mode === 'method', ordinary = method || mode === 'ordinary', callable = ordinary || mode === 'callable', nested = callable || mode === 'nested', aliases = nested || mode === 'aliases'
  const entries = Object.entries(sources)
  check(path(entry) && entries.length > 0 && entries.length <= 8, 'Invalid owned record modules')
  const modules = entries.map(([url, source]) => {
    check(path(url) && typeof source === 'string' && source.length <= 4096)
    const file = ts.createSourceFile(url, source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS)
    check(file.parseDiagnostics.length === 0 && file.statements.length <= 32, 'Invalid owned record source')
    const imports = [], bindings = [], steps = [], exports = [], requests = [], namespaceImports = [], effectImports = []
    const methods = createOwnedMethodBindings(), functions = new Set(), classesByName = new Map(), keys = keyed ? new Map() : null
    const generators = new Set(direct ? file.statements.filter(s=>ts.isFunctionDeclaration(s) && s.asteriskToken).map(s=>identifier(s.name)) : [])
    const asyncGenerators = new Set(queuedAsync ? file.statements.filter(s=>ts.isFunctionDeclaration(s) && s.asteriskToken &&
      s.modifiers?.some(m=>m.kind===ts.SyntaxKind.AsyncKeyword)).map(s=>identifier(s.name)) : [])
    const asyncInstances=new Set(), asyncTickets=new Set()
    const ownedGeneratorInstances = new Set(), ownedGeneratorResults = new Set()
    const projectGeneratorResult = node => {
      const n = unwrap(node)
      if (direct && n && ts.isPropertyAccessExpression(n) && !n.questionDotToken &&
          ts.isIdentifier(n.expression) && ownedGeneratorResults.has(n.expression.text) && ['value','done'].includes(n.name.text))
        return ['owned-generator-result-get',n.expression.text,n.name.text]
    }
    const recordNames = new Set(callable ? file.statements.filter(ts.isFunctionDeclaration)
      .map(stmt => { const fn = identifier(stmt.name); functions.add(fn); return fn }) : [])
    for (const stmt of file.statements) {
      if (ts.isImportDeclaration(stmt)) {
        const item = stmt.importClause
        check(ts.isStringLiteral(stmt.moduleSpecifier) && path(stmt.moduleSpecifier.text) && !stmt.attributes &&
          !item?.isTypeOnly && !item?.name && (!item || item.namedBindings && ts.isNamedImports(item.namedBindings)))
        const target = stmt.moduleSpecifier.text
        if (!requests.includes(target)) requests.push(target)
        if (!item || item.namedBindings.elements.length === 0) {
          if (!effectImports.includes(target)) effectImports.push(target)
        } else for (const namedImport of item.namedBindings.elements) {
          check(!namedImport.isTypeOnly)
          imports.push([target, identifier(namedImport.propertyName ?? namedImport.name), identifier(namedImport.name)])
        }
      } else if (classes && ts.isClassDeclaration(stmt)) {
        const name = identifier(stmt.name), mods = stmt.modifiers ?? []
        check(mods.length === 0 || mods.length === 1 && mods[0].kind === ts.SyntaxKind.ExportKeyword,
          'Unsupported bounded class declaration modifiers')
        const heritage = stmt.heritageClauses
        let parent
        if (derivedClasses && heritage?.length) {
          check(heritage.length === 1 && heritage[0].token === ts.SyntaxKind.ExtendsKeyword && heritage[0].types.length === 1 &&
            !heritage[0].types[0].typeArguments, 'Expected one bounded base class')
          parent = identifier(heritage[0].types[0].expression)
          check(classesByName.has(parent) && !classesByName.get(parent).parent, 'Expected earlier local base class')
        }
        const superTarget = superMethods && parent ? (key, arity) =>
          methods.arity(ownedClassPrototypeKey(parent), key) === arity : null
        const [constructor, entries, privateName] = lowerOwnedClass(stmt, name, lowerOrdinary, parent !== undefined, superTarget, privateClasses)
        classesByName.set(name, { entries, parent })
        const proto = ownedClassPrototypeKey(name)
        if (parent) check(methods.prototype(proto, ownedClassPrototypeKey(parent)), 'Invalid private derived prototype')
        for (const [key, body] of entries) methods.install(proto, key, ownedArity(body))
        bindings.push([name, true, mods.length === 1])
        steps.push(parent ? (privateName ?
          ['owned-derived-private-class-def', name, parent, constructor, entries, privateName] :
          ['owned-derived-class-def', name, parent, constructor, entries]) : privateName ? ['owned-private-class-def', name, constructor, entries, privateName] :
            ['owned-class-def', name, constructor, entries])
      } else if (asyncGenerator && ts.isFunctionDeclaration(stmt) && stmt.asteriskToken &&
          stmt.modifiers?.some(m=>m.kind===ts.SyntaxKind.AsyncKeyword)) {
        const name=identifier(stmt.name)
        bindings.push([name,true,false])
        steps.push(['owned-async-generator-def',name,lowerOwnedAsyncGenerator(stmt,ownedRecordName,completingAsync,queuedAsync)])
      } else if (generator && ts.isFunctionDeclaration(stmt) && stmt.asteriskToken) {
        const name = identifier(stmt.name), plan = lowerOwnedGenerator(stmt, ownedRecordName, direct)
        bindings.push([name, true, false])
        steps.push(['owned-generator-def',name,plan])
      } else if (callable && ts.isFunctionDeclaration(stmt)) {
        const fn = identifier(stmt.name), mods = stmt.modifiers ?? [], params = stmt.parameters
        const pair = defaults && params.length === 2 && params.every(p => p.initializer)
        check(mods.length === 0 || mods.length === 1 && mods[0].kind === ts.SyntaxKind.ExportKeyword)
        check(!stmt.asteriskToken && !stmt.typeParameters && !stmt.type &&
          (params.length === 1 || ordinary && params.length === 2) && params.every(param =>
            !param.dotDotDotToken && (pair || !param.initializer) && !param.questionToken && !param.type && !param.modifiers?.length) &&
          stmt.body?.statements.length === 1 && ts.isReturnStatement(stmt.body.statements[0]) && stmt.body.statements[0].expression,
          'Expected bounded ordinary declaration')
        const names = params.map(p => identifier(p.name)), result = stmt.body.statements[0].expression
        check(new Set(names).size === names.length && (!ordinary || !names.includes(fn)), 'Invalid ordinary parameter scope')
        let descriptor
        if (ordinary) {
          const property = node => {
            if (pair && ts.isPropertyAccessExpression(node) && !node.questionDotToken &&
              named(node.expression, 'arguments') && named(node.name, 'length')) return ['arguments-length']
            if (!(ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) || node.questionDotToken) return null
            const receiver = method && node.expression.kind === ts.SyntaxKind.ThisKeyword
            if (!receiver && !named(node.expression, fn)) return null
            const literalKey = ts.isPropertyAccessExpression(node) ? node.name.text : literal(node.argumentExpression)?.[1]
            check(ownedRecordKey(literalKey), 'Invalid lexical callable data reference')
            return [receiver ? 'receiver-read' : 'owned-read', literalKey]
          }
          descriptor = ['bounded-ordinary-expression', lowerOrdinary(result, names, fn, property), ...(pair ?
            ['owned-default-pair', lowerOrdinary(params[1].initializer, names, fn, null),
              lowerOrdinary(params[0].initializer, names, fn, null)] : names.length === 2 ? [2] : [])]
          check(validOwnedOrdinary(descriptor, method, null, null, pair), 'Unsupported ordinary owned function operations')
        } else check(named(result, names[0]), 'Expected bounded ordinary identity declaration')
        bindings.push([fn, true, mods.length === 1])
        steps.push(['owned-record-def', fn, ordinary ? 'ordinary' : 'callable', ...(ordinary ? [descriptor] : [])])
      } else if (ts.isVariableStatement(stmt)) {
        const d = stmt.declarationList, flags = d.flags & ts.NodeFlags.BlockScoped
        const mods = stmt.modifiers ?? []
        check(mods.length === 0 || mods.length === 1 && mods[0].kind === ts.SyntaxKind.ExportKeyword)
        check([0, ts.NodeFlags.Let, ts.NodeFlags.Const].includes(flags))
        for (const decl of d.declarations) {
          check(!decl.type && !decl.exclamationToken)
          if (patternMode && ts.isArrayBindingPattern(decl.name)) {
            check(flags === ts.NodeFlags.Const && decl.initializer, 'Expected initialized owned const array pattern')
            const from = identifier(decl.initializer)
            const pattern = decl.name.elements.map(el => {
              if (ts.isOmittedExpression(el)) return ['elision']
              check(ts.isBindingElement(el) && !el.propertyName && !(el.dotDotDotToken && el.initializer),
                'Expected flat owned array binding')
              const name = identifier(el.name)
              const kind = el.dotDotDotToken ? 'rest' : el.initializer ? 'default' : 'bind'
              check(!(kind === 'rest' && mods.length), 'Owned rest array cannot be exported')
              bindings.push([name, false, mods.length === 1])
              if (kind === 'rest') recordNames.add(name)
              if (kind !== 'default') return [kind, name]
              const expr = unwrap(el.initializer), primitive = literal(expr)
              if (primitive) return [kind, name, primitive[0] === 'string' ? ['owned-string', primitive[1]] : primitive]
              check(ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.PlusToken && numeric(expr.right),
                'Expected bounded array binding default')
              return [kind, name, ['prior-number-add', identifier(expr.left), Number(expr.right.text)]]
            })
            check(validOwnedArrayPattern(pattern, ownedRecordName), 'Invalid bounded array binding pattern')
            steps.push(['owned-array-bind', from, pattern])
            continue
          }
          const name = identifier(decl.name), init = decl.initializer
          bindings.push([name, flags !== ts.NodeFlags.Const, mods.length === 1])
          if(queuedAsync && init){
            if(ts.isAwaitExpression(init) && ts.isIdentifier(init.expression) && asyncTickets.has(init.expression.text)){
              check(flags===ts.NodeFlags.Const&&!mods.length,'Expected private awaited generator result')
              ownedGeneratorResults.add(name)
              steps.push(['owned-async-await',name,init.expression.text])
              continue
            }
            if(plainCall(init)){
              const call=init.expression
              if(ts.isIdentifier(call)&&asyncGenerators.has(call.text)){
                check(flags===ts.NodeFlags.Const&&!mods.length&&init.arguments.length===1&&numeric(init.arguments[0]),
                  'Expected private owned async-generator instance')
                asyncInstances.add(name)
                steps.push(['owned-async-instance',name,call.text,Number(init.arguments[0].text)])
                continue
              }
              if(ts.isPropertyAccessExpression(call)&&!call.questionDotToken&&ts.isIdentifier(call.expression)&&
                  asyncInstances.has(call.expression.text)&&['next','return'].includes(call.name.text)){
                const [arg]=init.arguments
                check(flags===ts.NodeFlags.Const&&!mods.length&&init.arguments.length<=1&&
                  (arg ? numeric(arg) : call.name.text==='next'),'Expected private bounded async request')
                asyncTickets.add(name)
                steps.push(['owned-async-request',name,call.expression.text,call.name.text,arg?Number(arg.text):0])
                continue
              }
            }
          }
          if (direct && plainCall(init)) {
            if (ts.isIdentifier(init.expression) && generators.has(init.expression.text)) {
              check(flags === ts.NodeFlags.Const && !mods.length && init.arguments.length === 1 && numeric(init.arguments[0]),
                'Expected private owned generator instance and one numeric input')
              ownedGeneratorInstances.add(name)
              steps.push(['owned-generator-instance',name,init.expression.text,Number(init.arguments[0].text)])
              continue
            }
            const call = init.expression
            if (ts.isPropertyAccessExpression(call) && !call.questionDotToken && ts.isIdentifier(call.expression) &&
                ownedGeneratorInstances.has(call.expression.text) && ['next','return'].includes(call.name.text)) {
              check(flags === ts.NodeFlags.Const && !mods.length && init.arguments.length <= 1,'Expected private owned generator request result')
              const arg = init.arguments[0]
              let value
              if (!arg || named(arg,'undefined') || ts.isVoidExpression(arg) && numeric(arg.expression) && Number(arg.expression.text)===0)
                value = {kind:'undefined'}
              else if (arg.kind === ts.SyntaxKind.NullKeyword) value = null
              else { check(numeric(arg),'Unsupported owned generator control value'); value=Number(arg.text) }
              ownedGeneratorResults.add(name)
              steps.push(['owned-generator-request',name,call.expression.text,call.name.text,value])
              continue
            }
          }
          const iterator = custom && lowerOwnedIterator(init, ownedRecordName)
          if (iterator) {
            check(flags === ts.NodeFlags.Const && !mods.length, 'Owned iterator factory must remain private const')
            steps.push(['owned-iterator-def', name, iterator])
            continue
          }
          if (keyed && plainCall(init) && named(init.expression, 'Symbol')) {
            const description = init.arguments[0]
            check(flags === ts.NodeFlags.Const && mods.length === 0 && init.arguments.length === 1 &&
              ts.isStringLiteral(description) && validString(description.text), 'Invalid bounded Symbol declaration')
            keys.set(name, 'symbol')
            steps.push(['owned-symbol-def', name, description.text])
          } else if (keyed && init && ts.isIdentifier(init) && keys.get(init.text) === 'symbol') {
            check(flags === ts.NodeFlags.Let && mods.length === 0, 'Invalid bounded mutable Symbol alias')
            keys.set(name, 'mutable')
            steps.push(['owned-symbol-alias', name, init.text])
          } else if (!flags) {
            check(!init, 'Owned var declarations do not accept inline initializers')
            recordNames.add(name)
            steps.push(['owned-record-def', name, 'var'])
          } else if (classes && init && ts.isNewExpression(init)) {
            const constructor = identifier(init.expression), args = init.arguments
            const arg=args?.[0]
            check(flags === ts.NodeFlags.Const && !init.typeArguments && args?.length === 1 &&
              (numeric(arg)||importedConstructor&&ts.isIdentifier(arg)) &&
              classesByName.has(constructor), 'Expected prior local base class and one bounded constructor argument')
            const proto = ownedClassPrototypeKey(constructor)
            check(methods.prototype(name, proto), 'Invalid owned instance prototype')
            recordNames.add(name)
            steps.push(['owned-class-construct',name,constructor,numeric(arg)?Number(arg.text):['binding',identifier(arg)]])
          } else if (arrays && init && ts.isArrayLiteralExpression(init)) {
            check(flags === ts.NodeFlags.Const && init.elements.length <= ownedArrayBound, 'Expected bounded local array')
            const elements = init.elements.map(el => {
              if (spread && ts.isSpreadElement(el)) return ['owned-array-spread', identifier(el.expression)]
              if (ts.isOmittedExpression(el)) return ['hole']
              const value = literal(el)
              if (value) return value[0] === 'string' ? ['owned-string', value[1]] : value
              check(named(el, 'undefined'), 'Expected bounded array element')
              return ['owned-undefined']
            })
            recordNames.add(name)
            steps.push(['owned-array-def', name, elements])
          } else if (emptyObject(init)) {
            check(flags === ts.NodeFlags.Const, 'Lexical record binding must be const')
            recordNames.add(name)
            steps.push(['owned-record-def', name, 'empty'])
          } else if (prototypes && init && ts.isObjectLiteralExpression(init)) {
            const isPrototype = property => ts.isPropertyAssignment(property) &&
              (named(property.name, '__proto__') || ts.isStringLiteral(property.name) && property.name.text === '__proto__')
            const props = [...init.properties]
            const property = props.length && isPrototype(props[0]) ? props.shift() : null
            check(flags === ts.NodeFlags.Const && (accessors
              ? props.length <= (setters ? 6 : 3) && props.every(prop => ts.isGetAccessorDeclaration(prop) || setters && ts.isSetAccessorDeclaration(prop)) : property && props.length === 0),
              'Expected owned prototype initializer or bounded getter slots')
            if (property) {
              const parent = identifier(property.initializer)
              check(recordNames.has(parent) && methods.prototype(name, parent), 'Invalid owned prototype chain')
              steps.push(['owned-record-prototype', name, parent])
            } else steps.push(['owned-record-def', name, 'empty'])
            recordNames.add(name)
            const names = new Set()
            for (const getter of props) {
              const key = ts.isIdentifier(getter.name) || ts.isStringLiteral(getter.name) ? getter.name.text : null
              const stmts = getter.body?.statements, setter = ts.isSetAccessorDeclaration(getter), slot = (setter ? 'set:' : 'get:') + key
              check(ownedRecordKey(key) && !names.has(slot) && !getter.modifiers?.length && getter.parameters.length === (setter ? 1 : 0) &&
                !getter.type && stmts && stmts.length >= 1 && stmts.length <= 2, 'Invalid owned getter declaration')
              const property = node => {
                if (!(ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) ||
                  node.questionDotToken || node.expression.kind !== ts.SyntaxKind.ThisKeyword) return null
                const field = ts.isPropertyAccessExpression(node) ? node.name.text : literal(node.argumentExpression)?.[1]
                check(ownedRecordKey(field), 'Invalid owned getter receiver field')
                return ['receiver-read', field]
              }
              if (setter) {
                const descriptor = lowerOwnedReceiverWriter(getter, stmts, name, property, lowerOrdinary)
                names.add(slot)
                steps.push(['owned-setter-install', name, key, descriptor])
                continue
              }
              const lower = node => lowerOrdinary(node, [], name, property)
              const last = stmts.at(-1)
              check((ts.isReturnStatement(last) || ts.isThrowStatement(last)) && last.expression, 'Expected owned getter completion')
              let body = lower(last.expression)
              if (ts.isThrowStatement(last)) body = ['throw-number', body]
              if (stmts.length === 2) {
                const first = stmts[0]
                check(ts.isExpressionStatement(first) && plainCall(first.expression) && named(first.expression.expression, 'observe') &&
                  first.expression.arguments.length === 1, 'Expected bounded owned getter observation')
                body = ['block', ['observe-value', lower(first.expression.arguments[0])], body]
              }
              const descriptor = ['bounded-ordinary-expression', body]
              check(validOwnedGetter(descriptor), 'Invalid owned getter body')
              names.add(slot)
              steps.push(['owned-accessor-install', name, key, descriptor])
            }
          } else if (aliases && flags === ts.NodeFlags.Const && ts.isIdentifier(init ?? decl) && recordNames.has(init.text)) {
            recordNames.add(name)
            if (prototypes) methods.alias(name, init.text)
            steps.push(['owned-record-alias', name, init.text])
          } else {
            const ref = method && flags === ts.NodeFlags.Const && init &&
              (ts.isPropertyAccessExpression(init) || ts.isElementAccessExpression(init)) && literalMember(init, keys)
            if (ref && methods.arity(...ref)) {
              recordNames.add(name)
              steps.push(['owned-method-extract', name, ...ref])
              if (privateClasses) functions.add(name)
            } else steps.push(['init', name, projectGeneratorResult(init) ?? projection(init, nested, callable, ordinary, method, argumentTree, setters, updates, keys, ownKeys, descriptors, integrity, arrays)])
          }
        }
      } else if (iteration && ts.isForOfStatement(stmt)) {
        steps.push(lowerOwnedForOf(stmt, custom, generator, asyncGenerator))
      } else {
        check(ts.isExpressionStatement(stmt), 'Unsupported owned record module statement')
        const expr = stmt.expression
        if(lowerIntrinsic&&ts.isAwaitExpression(expr)){
          steps.push(['promise-await',...lowerIntrinsic(expr.expression)])
          continue
        }
        const pulses=asyncGenerator && lowerOwnedAsyncPulse(expr)
        if(pulses){steps.push(['owned-async-pulse',pulses]);continue}
        if (integrity && plainCall(expr) && ts.isPropertyAccessExpression(expr.expression) && !expr.expression.questionDotToken &&
            named(expr.expression.expression, 'Object') && ['preventExtensions', 'seal', 'freeze'].includes(expr.expression.name.text)) {
          check(expr.arguments.length === 1, 'Expected bounded integrity operation arity')
          steps.push(['owned-integrity', identifier(expr.arguments[0]), expr.expression.name.text])
          continue
        }
        if (descriptors && plainCall(expr) && ts.isPropertyAccessExpression(expr.expression) && !expr.expression.questionDotToken &&
            named(expr.expression.expression, 'Object') && named(expr.expression.name, 'defineProperty')) {
          check(expr.arguments.length === 3, 'Expected bounded defineProperty arity')
          const [owner, key, descriptor] = expr.arguments
          steps.push(['owned-define-data', identifier(owner), lowerOwnedKey(key, keys), lowerOwnedDescriptor(descriptor)])
          continue
        }
        if (ownKeys && ts.isDeleteExpression(expr)) {
          const ref = literalMember(expr.expression, keys)
          check(ref, 'Expected scoped own data deletion')
          steps.push(['owned-delete-data', ...ref])
          continue
        }
        const iife = lowerIife(expr, nested)
        if (iife) steps.push(iife)
        else if (plainCall(expr) && named(expr.expression, 'observe') && expr.arguments.length === 1)
          steps.push(['observe', projectGeneratorResult(expr.arguments[0]) ?? projection(expr.arguments[0], nested, callable, ordinary, method, argumentTree, setters, updates, keys, ownKeys, descriptors, integrity, arrays)])
        else {
          check(ts.isBinaryExpression(expr) && (expr.operatorToken.kind === ts.SyntaxKind.EqualsToken ||
            updates && expr.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken))
          const ref = method && literalMember(expr.left, keys)
          if (ref && expr.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(expr.right) && functions.has(expr.right.text)) {
            methods.install(...ref, 1)
            steps.push(['owned-method-install', ...ref, identifier(expr.right)])
          } else if (setters && ref) steps.push(['owned-set-effect', projection(expr, nested, callable, ordinary, method, argumentTree, setters, updates, keys, ownKeys, descriptors, integrity, arrays)])
          else steps.push(['write', identifier(expr.left), projection(expr.right, nested, callable, ordinary, method, argumentTree, false, false, keys)])
        }
      }
    }
    return { url, imports, bindings, steps, exports, requests, namespaceImports, effectImports }
  })
  const resumableFormat=lowerIntrinsic ? (modules.some(m=>m.steps.filter(([kind])=>kind==='promise-await').length>1)
    ? ownedMultiResumeClassArrayGraphFormat : ownedResumableClassArrayGraphFormat) : null
  return { format: resumableFormat ?? (localComposition ? ownedLocalClassArrayCompositionGraphFormat : multipleTapes ? ownedQueuedAsyncTapesGraphFormat : queuedAsync ? ownedQueuedAsyncGraphFormat : completingAsync ? ownedAsyncCompletionGraphFormat : asyncGenerator ? ownedAsyncGeneratorGraphFormat : direct ? ownedGeneratorDirectGraphFormat : generator ? ownedGeneratorIteratorGraphFormat : custom ? ownedIteratorGraphFormat : iteration ? ownedArrayForOfGraphFormat : patternMode ? ownedRecordArrayBindingGraphFormat : defaults ? ownedRecordArrayDefaultsGraphFormat : spread ? ownedRecordArraySpreadGraphFormat : arrays ? ownedRecordArrayGraphFormat : integrity ? ownedRecordIntegrityGraphFormat : descriptors ? ownedRecordDescriptorGraphFormat : ownKeys ? ownedRecordOwnKeysGraphFormat : keyed ? ownedRecordKeyGraphFormat : derivedPrivate ? ownedRecordDerivedPrivateGraphFormat : privateClasses ? ownedRecordPrivateGraphFormat : superMethods ? ownedRecordSuperGraphFormat : derivedClasses ? ownedRecordDerivedGraphFormat : classes ? ownedRecordClassGraphFormat : updates ? ownedRecordUpdateGraphFormat : setters ? ownedRecordSetterGraphFormat : accessors ? ownedRecordAccessorGraphFormat : prototypes ? ownedRecordPrototypeGraphFormat : argumentTree ? ownedRecordArgumentGraphFormat : method ? ownedRecordMethodGraphFormat : ordinary ? ownedRecordOrdinaryGraphFormat : callable ? ownedRecordCallableGraphFormat : nested ? ownedRecordNestedGraphFormat : aliases ? ownedRecordAliasGraphFormat : ownedRecordGraphFormat), entry, modules }
}

export function createOwnedRecordHeap(invokeGetter = null, invokeSetter = null, journalPrivate = null, propertyKeys = createOwnedPropertyKeys()) {
  const storage = new WeakMap(), prototypes = new WeakMap(), accessors = new WeakMap(), attributes = new WeakMap()
  const nonextensible = new WeakSet(), arrays = new WeakSet()
  const isHandle = handle => storage.has(handle)
  const brands = new WeakMap(), privateSlots = new WeakMap()
  function brandName(token) { return brands.get(token)?.name ?? null }
  function createBrand(classId, name) {
    if (!ownedPrivateName(name)) throw Error('Invalid private brand')
    const token = Object.freeze({})
    brands.set(token, { classId, name })
    return token
  }
  function installPrivate(receiver, brand) {
    if (!isHandle(receiver) || !brands.has(brand)) throw Error('Invalid private installation')
    let slots = privateSlots.get(receiver)
    if (!slots) { slots = new Map(); privateSlots.set(receiver, slots) }
    if (slots.has(brand) || slots.size >= 2) throw Error('Invalid private installation')
    slots.set(brand, { value: undefined })
    journalPrivate?.('install', brands.get(brand).classId, idOf(receiver))
  }
  function privateSlot(receiver, brand, name) {
    const slot = privateSlots.get(receiver)?.get(brand), selected = brands.get(brand)
    if (!selected || selected.name !== name || !slot) {
      journalPrivate?.('reject', selected?.classId, idOf(receiver) ?? null)
      throw new TypeError('Owned private brand mismatch')
    }
    return slot
  }
  function readPrivate(receiver, brand, name) {
    const slot = privateSlot(receiver, brand, name)
    journalPrivate?.('read', brands.get(brand).classId, idOf(receiver))
    return slot.value
  }
  function writePrivate(receiver, brand, name, value) {
    const slot = privateSlot(receiver, brand, name)
    if (!validNumber(value)) throw new TypeError('Owned private write outside numeric profile')
    slot.value = value
    journalPrivate?.('write', brands.get(brand).classId, idOf(receiver))
  }
  let count = 0
  const identity = new WeakMap()
  const callTargets = new WeakMap()
  const callableProperties = new Set(['name', 'length', 'prototype', 'arguments', 'caller', 'call', 'apply', 'bind'])
  const makeCallable = (body = 'numeric-identity', id, home = undefined, brand = undefined) => { const ref = make(); callTargets.set(ref, { body, id, home, brand }); return ref }
  function call(ref, argument, journal, receiver = undefined, method = false, superJournal = null) {
    const { body, id, home, brand } = callTargets.get(ref) ?? {}
    if (body === 'numeric-identity' && validNumber(argument)) return argument
    const defaultPair = hasOwnedArrayDefaults(body)
    const actualsFit = defaultPair ? validOwnedDefaultActuals : a => validOwnedActuals(a) && ownedArity(body) === a.length
    const validSuper = home && superJournal ? (key, count) => ownedRecordKey(key) && [1, 2].includes(count) : null
    if (!validOwnedOrdinary(body, method, validSuper, brandName(brand), defaultPair) || !actualsFit(argument))
      throw new TypeError('Invalid owned call target or argument')
    const run = runBoundedOrdinaryCall(id, body, () => { throw Error('External call outside owned ordinary profile') },
      argument.length === 1 && !defaultPair ? argument[0] : argument, 1, {
        defaultPair,
        validActuals: a => Array.isArray(a) ? actualsFit(a) : validNumber(a),
        arity: ownedArity(body), validKey: (key, op) => op === 'private-read' ? brand !== undefined && key === brandName(brand) :
          (op === 'owned-read' || method) && ownedRecordKey(key),
        validSuper, onEvent: superJournal ? journal : undefined,
        superCall: (key, operands) => {
          const outcome = reduceOwnedMemberCall({
            reference: () => {
              const start = prototypes.get(home)
              if (!start) throw Error('Owned super prototype missing')
              const slot = resolveDescriptor(start, key)
              if (slot?.kind !== 'data') throw Error('Owned super requires an admitted data method')
              const target = slot.value
              superJournal({ key: String(key), home: idOf(home), start: idOf(start),
                receiver: idOf(receiver) ?? null, target: idOf(target) })
              return ownedExpressionValue({ receiver, target })
            },
            argument: evaluate => ownedExpressionValue(evaluate()),
            isCallable: target => callTargets.has(target),
            invoke: (target, args, actualReceiver) => call(target, args, journal, actualReceiver, true, superJournal),
          }, operands)
          if (outcome.kind === 'throw') throw new TypeError(outcome.reason)
          return outcome.value
        },
        read: (key, op) => {
          if (op === 'private-read') return readPrivate(receiver, brand, key)
          if (op === 'receiver-read' && !isHandle(receiver)) throw new TypeError('Missing owned method receiver')
          return read(op === 'receiver-read' ? receiver : ref, key)
        },
      })
    if (!validNumber(run.result)) throw new TypeError('Owned ordinary result outside numeric profile')
    if (!superJournal) for (const event of run.events) journal(event)
    return run.result
  }
  function guardCallableProperty(ref, key) {
    if (callTargets.has(ref) && callableProperties.has(key)) throw new TypeError('Intrinsic callable property outside owned profile')
  }
  const make = parent => {
    if (count >= 8192) throw Error('Owned allocation limit exceeded')
    if (parent !== undefined && (!isHandle(parent) || callTargets.has(parent))) throw Error('Invalid owned prototype allocation')
    const ref = Object.freeze({})
    storage.set(ref, new Map())
    identity.set(ref, ++count)
    if (parent !== undefined) prototypes.set(ref, parent)
    return ref
  }
  function fields(ref) {
    const object = storage.get(ref)
    if (!object) throw new TypeError('Invalid owned record reference')
    return object
  }
  function arrayKey(ref, key) {
    if (!arrays.has(ref)) return null
    const name = propertyKeyIndex(key)
    if (name === 'length') return { kind: 'length' }
    const index = ownArrayIndex(name)
    if (index === null || index >= ownedArrayBound) throw Error('Array key outside bounded admitted index domain')
    return { kind: 'index', index }
  }
  function openArrayCursor(ref) {
    if (!arrays.has(ref)) throw Error('Not an admitted owned array')
    const port = { get length() { return read(ref, 'length') } }
    const cursor = { index: 0, done: false }, get = (_port, index) => read(ref, String(index))
    return { position: () => cursor.index, next: () => advanceArrayCursor(port, cursor, undefined, get),
      rest: () => drainArrayCursor(port, cursor, undefined, get) }
  }
  const arrayValues = ref => openArrayCursor(ref).rest()
  const encodeArrayValue = value => value === undefined ? ['owned-undefined'] :
    typeof value === 'string' ? ['owned-string', value] : [typeof value, value]
  function makeArray(elements) {
    if (!validOwnedArrayElements(elements)) throw Error('Invalid owned array elements')
    const ref = make()
    arrays.add(ref)
    const record = fields(ref)
    record.set('length', elements.length)
    attributes.set(ref, new Map([['length', { writable: true, configurable: false, enumerable: false }]]))
    for (const [index, [tag, value]] of elements.entries())
      if (tag !== 'hole') record.set(String(index), value)
    return ref
  }
  function resolveDescriptor(ref, key) {
    if (!ownedRecordKey(key) && !propertyKeys.isSymbol(key)) throw new TypeError('Invalid owned record key')
    const name = propertyKeys.resolve(key)
    arrayKey(ref, key)
    let current = ref
    for (let count = 0; count < 4; count++) {
      guardCallableProperty(current, key)
      const own = fields(current)
      if (own.has(name)) {
        const value = own.get(name), descriptor = accessors.get(value)
        return descriptor ? { kind: 'accessor', holder: current, ...descriptor } :
          { kind: 'data', holder: current, value, ...ownAttributes(current, name) }
      }
      const parent = prototypes.get(current)
      if (parent === undefined) return undefined
      current = parent
    }
    throw Error('Owned prototype depth exceeded')
  }
  function lookup(ref, key) {
    return readResolvedOwnedDescriptor(resolveDescriptor(ref,key),ref,key,invokeGetter)
  }
  function isExtensible(ref) {
    fields(ref)
    return !nonextensible.has(ref)
  }
  function guardCreate(ref, key) {
    if (!fields(ref).has(propertyKeys.resolve(key)) && !isExtensible(ref)) throw new TypeError('Owned object is not extensible')
  }
  function setIntegrity(ref, operation) {
    if (operation === 'preventExtensions') {
      fields(ref)
      nonextensible.add(ref)
      return []
    }
    if (!['seal', 'freeze'].includes(operation)) throw Error('Invalid owned integrity operation')
    const keys = ownDataKeys(ref) // Qualify the finite data-only profile first.
    nonextensible.add(ref)
    const update = operation === 'freeze' ? { configurable: false, writable: false } : { configurable: false }
    for (const key of keys) defineData(ref, key, update)
    return keys
  }
  function ownAttributes(ref, name) {
    return attributes.get(ref)?.get(name) ?? { writable: true, enumerable: true, configurable: true }
  }
  function ownDataDescriptor(ref, key) {
    if (!ownedRecordKey(key) && !propertyKeys.isSymbol(key)) throw TypeError('Invalid owned descriptor key')
    arrayKey(ref, key)
    const own = fields(ref), name = propertyKeys.resolve(key)
    if (!own.has(name)) return undefined
    const value = own.get(name)
    if (isHandle(value) || accessors.has(value)) throw TypeError('Owned descriptors require scalar data slots')
    return { value, ...ownAttributes(ref, name) }
  }
  function defineArrayLength(ref, update) {
    const own = fields(ref), current = ownDataDescriptor(ref, 'length')
    if (Object.hasOwn(update, 'value')) {
      if (typeof update.value !== 'number') throw Error('Array length coercion outside admitted profile')
      if (!Number.isInteger(update.value) || update.value < 0 || update.value > 4294967295)
        throw new RangeError('Invalid array length')
      if (update.value > ownedArrayBound) throw Error('Owned array capacity exceeded')
    }
    const change = reduceOwnedArrayLength(current, update, index => ownDataDescriptor(ref, String(index)))
    for (const index of change.deleted) {
      own.delete(String(index))
      attributes.get(ref).delete(String(index))
    }
    const { value, ...flags } = change.descriptor
    own.set('length', value)
    attributes.get(ref).set('length', flags)
    if (!change.ok) throw new TypeError('Owned ArraySetLength rejected')
  }
  function checkArrayIndexGrowth(ref, exotic) {
    if (exotic?.kind === 'index' && exotic.index >= fields(ref).get('length') && !ownAttributes(ref, 'length').writable)
      throw new TypeError('Owned array length is not writable')
  }
  function finishArrayIndex(ref, exotic) {
    if (exotic?.kind === 'index' && exotic.index >= fields(ref).get('length')) fields(ref).set('length', exotic.index + 1)
  }
  function defineData(ref, key, update) {
    const exotic = arrayKey(ref, key)
    if (exotic?.kind === 'length') return defineArrayLength(ref, update)
    checkArrayIndexGrowth(ref, exotic)

    const current = ownDataDescriptor(ref, key)
    const extensible = isExtensible(ref)
    const next = validateAndApplyOwnedDataDescriptor(current, update, extensible)
    if (!next) throw new TypeError(!current && !extensible ? 'Owned object is not extensible' : 'Owned data descriptor redefinition rejected')
    const own = fields(ref), name = propertyKeys.resolve(key)
    if (own.size >= 24 && !own.has(name)) throw Error('Owned record limit exceeded')
    own.set(name, next.value)
    if (!attributes.has(ref)) attributes.set(ref, new Map())
    const { value, ...flags } = next
    attributes.get(ref).set(name, flags)
    finishArrayIndex(ref, exotic)
  }
  function assignScalar(ref, key, value, dispatchSetter = true) {
    const exotic = arrayKey(ref, key), descriptor = resolveDescriptor(ref, key)
    if (exotic?.kind === 'length') {
      if (!descriptor.writable) throw new TypeError('Owned array length is not writable')
      defineArrayLength(ref, { value })
      return false
    }
    checkArrayIndexGrowth(ref, exotic)
    if (descriptor?.kind === 'accessor') {
      if (!descriptor.setter) throw new TypeError('Owned getter has no setter')
      if (!dispatchSetter) throw Error('Nested setter dispatch outside owned receiver write profile')
      if (!validNumber(value)) throw new TypeError('Owned setter argument outside numeric profile')
      invokeSetter(descriptor.holder, ref, String(key), descriptor.setter, value)
      return true
    }
    if (descriptor?.kind === 'data' && !descriptor.writable) throw new TypeError('Owned data property is not writable')
    guardCreate(ref, key)
    const record = fields(ref), name = propertyKeys.resolve(key)
    if (record.size >= 24 && !record.has(name)) throw Error('Owned record limit exceeded')
    record.set(name, value)
    finishArrayIndex(ref, exotic)
    return false
  }
  function installAccessor(ref, key, kind, body) {
    if (arrays.has(ref)) throw Error('Array slots admit scalar data only')
    if (!ownedRecordKey(key) || !(kind === 'getter' ? invokeGetter && validOwnedGetter(body) :
      kind === 'setter' && invokeSetter && validOwnedSetter(body))) throw Error('Invalid owned accessor install')
    const record = fields(ref), name = propertyKeys.resolve(key), token = record.get(name)
    const existing = accessors.get(token)
    if (existing) {
      if (existing[kind]) throw Error('Duplicate owned accessor installation')
      existing[kind] = body
      return
    }
    guardCreate(ref, key)
    if (record.has(name) || record.size >= 24) throw Error('Owned accessor installation requires a fresh slot')
    const marker = Object.freeze({})
    accessors.set(marker, { [kind]: body })
    record.set(name, marker)
  }
  function read(ref, key) {
    const value = lookup(ref, key)
    if (isHandle(value)) throw new TypeError('Owned record cannot be observed as scalar')
    return value
  }
  function path(ref, steps) {
    check(ownedRecordPath(steps), 'Invalid owned nested path')
    for (const key of steps.slice(0, -1)) ref = lookup(ref, key)
    return read(ref, steps.at(-1))
  }
  function execute(ref, body, note, write, nested = false) {
    check(validOwnedProgram(body, nested), 'Invalid bounded owned record program')
    function put(ref, key, value) {
      if (isHandle(value)) {
        const descriptor = resolveDescriptor(ref, key)
        if (descriptor?.kind === 'accessor') throw Error('Owned child fallback cannot overwrite an accessor')
        if (descriptor?.kind === 'data' && !descriptor.writable) throw new TypeError('Owned data property is not writable')
        guardCreate(ref, key)
        const record = fields(ref)
        if (record.size >= 24 && !record.has(key)) throw Error('Owned record limit exceeded')
        record.set(key, value)
        return false
      }
      return assignScalar(ref, key, value)
    }
    function evaluate(ref, [op, a, b], prefix) {
      if (op === 'owned-undefined') return undefined
      if (op === 'number' || op === 'owned-string') return a
      if (op === 'get') return read(ref, evaluate(ref, a, prefix))
      const raw = evaluate(ref, a, prefix)
      if (!ownedRecordKey(raw)) throw new TypeError('Invalid owned record key')
      const key = String(raw), value = evaluate(ref, b, prefix)
      if (!put(ref, key, value)) write(key, value, prefix)
      return value
    }
    function run(ref, body, prefix) {
      for (const row of body) {
        const [op, field, mode, childBody] = row
        if (op === 'note') note(evaluate(ref, field, prefix))
        else if (op === 'child') {
          const key = String(field)
          let child = lookup(ref, key)
          if (mode === 'ensure' && child === undefined) {
            const present = fields(ref).has(key)
            if (arrays.has(ref)) throw Error('Array slots admit scalar data only')
            guardCreate(ref, key)
            child = make()
            put(ref, key, child)
            write(key, undefined, prefix, { kind: 'owned-child', id: identity.get(child), replaced: present ? 'undefined' : 'missing' })
          }
          if (!isHandle(child)) throw new TypeError('Owned child must reference a private allocation')
          run(child, childBody, [...prefix, key])
        } else evaluate(ref, row, prefix)
      }
    }
    run(ref, body, [])
  }
  function installMethod(ref, key, method) {
    if (arrays.has(ref)) throw Error('Array slots admit scalar data only')
    if (!(ownedRecordKey(key) || propertyKeys.isSymbol(key)) || !callTargets.has(method)) throw new TypeError('Invalid owned method installation')
    const descriptor = resolveDescriptor(ref, key)
    if (descriptor?.kind === 'accessor') throw Error('Owned method installation requires a data slot')
    if (descriptor?.kind === 'data' && !descriptor.writable) throw new TypeError('Owned data property is not writable')
    guardCreate(ref, key)
    const record = fields(ref), name = propertyKeys.resolve(key)
    if (record.size >= 24 && !record.has(name)) throw Error('Owned record limit exceeded')
    record.set(name, method)
  }
  function methodRef(ref, key) {
    const target = lookup(ref, key)
    if (!callTargets.has(target)) throw new TypeError('Owned member is not callable')
    return target
  }
  const idOf = ref => identity.get(ref)
  function ownDataKeys(ref) {
    const own = fields(ref)
    if ([...own.values()].some(value => isHandle(value) || accessors.has(value)))
      throw TypeError('Own key projection requires ordinary scalar data slots')
    return ordinaryOwnPropertyKeys(own.keys(), propertyKeys.isSymbol)
  }
  function deleteOwnData(ref, key) {
    if (!ownedRecordKey(key) && !propertyKeys.isSymbol(key)) throw TypeError('Invalid owned key deletion')
    arrayKey(ref, key)
    const name = propertyKeys.resolve(key), own = fields(ref), value = own.get(name)
    if (isHandle(value) || accessors.has(value)) throw TypeError('Only ordinary own data slots may be deleted')
    if (own.has(name) && !ownAttributes(ref, name).configurable) throw new TypeError('Owned data property is not configurable')
    attributes.get(ref)?.delete(name)
    return own.delete(name)
  }
  function inspect(ref) {
    return [...fields(ref)].map(([key, value]) => {
      if (accessors.has(value)) return [propertyKeys.journal(key), accessors.get(value).setter ?
        { kind: 'owned-accessor', get: Boolean(accessors.get(value).getter), set: true } : { kind: 'owned-getter' }]
      if (callTargets.has(value)) return [propertyKeys.journal(key), { kind: 'owned-method-ref', id: idOf(value) }]
      if (isHandle(value)) return [propertyKeys.journal(key), { kind: 'owned-child', id: identity.get(value), fields: inspect(value) }]
      const result = value === undefined ? { kind: 'undefined' } : { kind: typeof value, value }
      const own = attributes.get(ref)?.get(key)
      return [propertyKeys.journal(key), own ? { ...result, attributes: { ...own } } : result]
    })
  }
  return { make, makeArray, arrayValues, openArrayCursor, encodeArrayValue, isArray: value => arrays.has(value), makeCallable, createBrand, installPrivate, writePrivate, isHandle, read, path, call, ownDataKeys, ownDataDescriptor, defineData, deleteOwnData, isExtensible, setIntegrity, installGetter: (ref, key, body) => installAccessor(ref, key, 'getter', body),
    installSetter: (ref, key, body) => installAccessor(ref, key, 'setter', body), assignScalar, installMethod, methodRef, idOf,
    memberValue: lookup, prototype: ref => prototypes.get(ref), isCallable: ref => callTargets.has(ref), execute, inspect }
}
