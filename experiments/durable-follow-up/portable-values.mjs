import ts from 'typescript'
import { lowerEagerTerm } from './portable-eager-lowering.mjs'
import { isEagerOperator, applyEagerOperator } from './portable-operators.mjs'
import { completion, handlerAccepts, afterCleanup } from './portable-completion.mjs'
import { isPortScalar, observeScalar, finishFunction } from './portable-function-port.mjs'

// Closed experimental ECMAScript subset: no host effects, dynamic access or native eval.
const lazy = new Set(['&&', '||', '??'])
const isBinary = (op) => isEagerOperator(op) || lazy.has(op)
const id = /^[a-z][a-z0-9]{0,15}$/
const keyword = new Set('await break case catch class const continue debugger default delete do else enum export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield eval arguments'.split(' '))
const validId = (n) => typeof n === 'string' && id.test(n) && !keyword.has(n)
const format = 'portable-values/5'
const functionFormat = 'portable-values-function/1'
const scopedUnresolvable = 'portablemiss'
const need = (ok) => { if (!ok) throw new Error('Outside portable values profile') }
const excludedKeys = new Set([
  '__proto__', 'constructor', 'hasOwnProperty', 'isPrototypeOf', 'propertyIsEnumerable',
  'toLocaleString', 'toString', 'valueOf', '__defineGetter__', '__defineSetter__',
  '__lookupGetter__', '__lookupSetter__',
])
const acceptableKey = (text) => typeof text === 'string' && text.length <= 128 && !excludedKeys.has(text)
const isString = (v) => typeof v === 'string' && v.length <= 128
const primitive = (v) => v === null || typeof v === 'boolean' || isString(v) ||
  typeof v === 'number' && Number.isFinite(v) && !Object.is(v, -0)

export function lowerValues(source, { functionPort = false } = {}) {
  need(typeof source === 'string' && source.length <= 4096)
  const file = ts.createSourceFile('fixture.mjs', source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS)
  need(file.parseDiagnostics.length === 0 && file.statements.length === 1)
  const [fn] = file.statements
  need(ts.isFunctionDeclaration(fn) && fn.name?.text === 'run' &&
    fn.modifiers?.length === 1 && fn.modifiers[0].kind === ts.SyntaxKind.ExportKeyword &&
    !fn.asteriskToken && !fn.type && !fn.typeParameters && fn.parameters.length === (functionPort ? 1 : 0) && fn.body)
  const name = (n) => { need(n && ts.isIdentifier(n) && validId(n.text) && (!functionPort || n.text !== 'observe')); return n.text }
  let parameter
  if (functionPort) {
    const [p] = fn.parameters
    need(!p.type && !p.initializer && !p.dotDotDotToken && !p.questionToken && !p.modifiers?.length)
    parameter = name(p.name)
  }
  function expr(n, d) {
    need(n && d < 32)
    if (ts.isParenthesizedExpression(n)) return expr(n.expression, d + 1)
    if (ts.isNumericLiteral(n)) {
      need(/^(0|[1-9][0-9]{0,8})$/.test(n.getText()))
      return ['lit', Number(n.text)]
    }
    if (ts.isStringLiteral(n)) { need(isString(n.text)); return ['lit', n.text] }
    if (n.kind === ts.SyntaxKind.TrueKeyword) return ['lit', true]
    if (n.kind === ts.SyntaxKind.FalseKeyword) return ['lit', false]
    if (n.kind === ts.SyntaxKind.NullKeyword) return ['lit', null]
    if (ts.isTypeOfExpression(n)) {
      let operand=n.expression
      while(ts.isParenthesizedExpression(operand))operand=operand.expression
      return ['typeofId',name(operand)]
    }
    if (ts.isIdentifier(n)) return ['get', name(n)]
    if (ts.isArrayLiteralExpression(n)) {
      need(n.elements.length <= 16)
      return ['array', n.elements.map((element) => expr(element, d + 1))]
    }
    if (ts.isObjectLiteralExpression(n)) {
      need(n.properties.length <= 16)
      return ['object', n.properties.map((property) => {
        need(ts.isPropertyAssignment(property) && !property.questionToken && !property.exclamationToken)
        return [keyExpression(property.name, d + 1), expr(property.initializer, d + 1)]
      })]
    }
    if (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) {
      const [receiver, key] = member(n, d + 1)
      return ['member', receiver, key]
    }
    if (ts.isArrowFunction(n)) {
      need(!n.modifiers?.length && !n.type && !n.typeParameters && n.parameters.length <= 2 && ts.isBlock(n.body))
      const params = n.parameters.map((p) => {
        need(!p.type && !p.initializer && !p.dotDotDotToken && !p.questionToken && !p.modifiers?.length)
        return name(p.name)
      })
      return ['closure', params, block(n.body, d + 1)]
    }
    if (ts.isCallExpression(n)) {
      need(!n.questionDotToken && !n.typeArguments && n.arguments.length <= 2)
      return ['call', expr(n.expression, d + 1), n.arguments.map((a) => expr(a, d + 1))]
    }
    if (functionPort && ts.isConditionalExpression(n))
      return ['select', expr(n.condition, d + 1), expr(n.whenTrue, d + 1), expr(n.whenFalse, d + 1)]
    if (ts.isBinaryExpression(n)) {
      const eager = lowerEagerTerm(n, (operand) => expr(operand, d + 1))
      if (eager) return ['binary', eager.operator, eager.left, eager.right]
      const operator = n.operatorToken.getText()
      if (operator === '=') {
        if (ts.isPropertyAccessExpression(n.left) || ts.isElementAccessExpression(n.left)) {
          const [receiver, key] = member(n.left, d + 1)
          return ['setMember', receiver, key, expr(n.right, d + 1)]
        }
        return ['assign', name(n.left), expr(n.right, d + 1)]
      }
      need(lazy.has(operator))
      // JS prohibits mixing bare ?? with && or ||, even on a skipped branch.
      const bare = (x) => ts.isBinaryExpression(x) && x.operatorToken.getText()
      const nested = [bare(n.left), bare(n.right)]
      need(operator !== '??' || !nested.some((x) => x === '&&' || x === '||'))
      need((operator !== '&&' && operator !== '||') || !nested.includes('??'))
      return ['binary', operator, expr(n.left, d + 1), expr(n.right, d + 1)]
    }
    throw new Error('Outside portable values profile')
  }
  function keyExpression(n, d) {
    if (ts.isComputedPropertyName(n)) return expr(n.expression, d + 1)
    need(ts.isIdentifier(n) || ts.isStringLiteral(n))
    need(acceptableKey(n.text))
    return ['lit', n.text]
  }
  function member(n, d) {
    need(!n.questionDotToken)
    return [expr(n.expression, d + 1), ts.isPropertyAccessExpression(n)
      ? keyExpression(n.name, d + 1) : expr(n.argumentExpression, d + 1)]
  }
  function block(n, d, loops = 0) {
    need(ts.isBlock(n) && d < 32)
    return n.statements.map((s) => {
      if (ts.isBlock(s)) return ['block', block(s, d + 1, loops)]
      if (ts.isVariableStatement(s)) {
        const l = s.declarationList
        need(!s.modifiers?.length && l.declarations.length === 1 && [ts.NodeFlags.Let, ts.NodeFlags.Const].includes(l.flags & ts.NodeFlags.BlockScoped))
        const [v] = l.declarations
        need(!v.type && !v.exclamationToken)
        return ['decl', name(v.name), Boolean(l.flags & ts.NodeFlags.Let), expr(v.initializer, d + 1)]
      }
      if (ts.isReturnStatement(s)) return ['return', expr(s.expression, d + 1)]
      if (ts.isThrowStatement(s)) return ['throw', expr(s.expression, d + 1)]
      if (ts.isExpressionStatement(s)) {
        const call = s.expression
        if (functionPort && ts.isCallExpression(call) && ts.isIdentifier(call.expression) && call.expression.text === 'observe') {
          need(!call.questionDotToken && !call.typeArguments && call.arguments.length === 1)
          return ['observe', expr(call.arguments[0], d + 1)]
        }
        return ['expr', expr(call, d + 1)]
      }
      if (ts.isIfStatement(s)) return ['if', expr(s.expression, d + 1), block(s.thenStatement, d + 1, loops), s.elseStatement ? block(s.elseStatement, d + 1, loops) : []]
      if (ts.isWhileStatement(s)) return ['while', expr(s.expression, d + 1), block(s.statement, d + 1, loops + 1)]
      if (ts.isBreakStatement(s) || ts.isContinueStatement(s)) {
        need(loops > 0 && !s.label)
        return [ts.isBreakStatement(s) ? 'break' : 'continue']
      }
      if (ts.isTryStatement(s)) {
        const binding = s.catchClause?.variableDeclaration
        need((s.catchClause || s.finallyBlock) && (!binding || !binding.type && !binding.initializer && !binding.exclamationToken))
        return ['try',
          block(s.tryBlock, d + 1, loops),
          binding ? name(binding.name) : null,
          s.catchClause ? block(s.catchClause.block, d + 1, loops) : null,
          s.finallyBlock ? block(s.finallyBlock, d + 1, loops) : null,
        ]
      }
      throw new Error('Outside portable values profile')
    })
  }
  const code = block(fn.body, 0)
  const plan = functionPort ? { format: functionFormat, parameter, code } : { format, code }
  validate(plan, functionPort)
  return plan
}

function validate(plan, functionPort = false) {
  need(functionPort
    ? plan?.format === functionFormat && Object.keys(plan).sort().join() === 'code,format,parameter' &&
      validId(plan.parameter) && plan.parameter !== 'observe'
    : plan?.format === format && Object.keys(plan).sort().join() === 'code,format')
  let budget = 256
  const tick = (d) => need(--budget >= 0 && d < 32)
  function e(v, d) {
    tick(d); need(Array.isArray(v))
    const [op, a, b, c] = v
    if (op === 'lit') need(v.length === 2 && primitive(a))
    else if (op === 'get' || op === 'typeofId') need(v.length === 2 && validId(a))
    else if (op === 'assign') { need(v.length === 3 && validId(a)); e(b, d + 1) }
    else if (op === 'select' && functionPort) { need(v.length === 4); e(a, d + 1); e(b, d + 1); e(c, d + 1) }
    else if (op === 'binary') { need(v.length === 4 && isBinary(a)); e(b, d + 1); e(c, d + 1) }
    else if (op === 'closure') {
      need(v.length === 3 && Array.isArray(a) && a.length <= 2 && a.every(validId) && new Set(a).size === a.length)
      blockCheck(b, d + 1, a)
    } else if (op === 'call') {
      need(v.length === 3 && Array.isArray(b) && b.length <= 2)
      e(a, d + 1); for (const arg of b) e(arg, d + 1)
    } else if (op === 'member' || op === 'setMember') {
      need(v.length === (op === 'member' ? 3 : 4))
      e(a, d + 1); e(b, d + 1)
      if (op === 'setMember') e(c, d + 1)
    } else if (op === 'array') {
      need(v.length === 2 && Array.isArray(a) && a.length <= 16)
      for (const element of a) e(element, d + 1)
    } else if (op === 'object') {
      need(v.length === 2 && Array.isArray(a) && a.length <= 16)
      for (const entry of a) {
        need(Array.isArray(entry) && entry.length === 2)
        e(entry[0], d + 1); e(entry[1], d + 1)
      }
    } else need(false)
  }
  function blockCheck(v, d, parameters = [], loops = 0) {
    tick(d); need(Array.isArray(v))
    const names = new Set(parameters)
    for (const s of v) {
      tick(d); need(Array.isArray(s))
      const [op, x, y, z, cleanup] = s
      if (op === 'decl') { need(s.length === 4 && validId(x) && !names.has(x) && typeof y === 'boolean'); names.add(x); e(z, d + 1) }
      else if (['return', 'throw', 'expr'].includes(op) || functionPort && op === 'observe') { need(s.length === 2); e(x, d + 1) }
      else if (op === 'block') { need(s.length === 2); blockCheck(x, d + 1, [], loops) }
      else if (op === 'if') { need(s.length === 4); e(x, d + 1); blockCheck(y, d + 1, [], loops); blockCheck(z, d + 1, [], loops) }
      else if (op === 'while') { need(s.length === 3); e(x, d + 1); blockCheck(y, d + 1, [], loops + 1) }
      else if (op === 'break' || op === 'continue') need(s.length === 1 && loops > 0)
      else if (op === 'try') {
        need(s.length === 5 && (y === null || validId(y)) &&
          (z !== null || cleanup !== null) && (z !== null || y === null))
        blockCheck(x, d + 1, [], loops)
        if (z !== null) blockCheck(z, d + 1, y === null ? [] : [y], loops)
        if (cleanup !== null) blockCheck(cleanup, d + 1, [], loops)
      }
      else need(false)
    }
  }
  blockCheck(plan.code, 0, functionPort ? [plan.parameter] : [])
}

class Abrupt {
  constructor(kind, value) { this.completion = completion(kind, value) }
  get kind() { return this.completion.kind }
  get value() { return this.completion.value }
}

// Runtime-only values cannot be injected as literals or sent over the wire.
class Closure {
  constructor(params, code, scopes) { Object.assign(this, { params, code, scopes }) }
}

// A language-level Error object can be caught as an opaque identity. The
// fixture has no reflection, constructors, properties or coercion for it.
class LanguageFault {
  constructor(name) { this.name = name }
}
const fault = (name) => new Abrupt('throw', new LanguageFault(name))
class ObjectValue { properties = new Map() }
class ArrayValue { constructor(elements) { this.elements = elements } }
const opaque = (value) => value instanceof Closure || value instanceof LanguageFault || value instanceof ObjectValue || value instanceof ArrayValue
function arrayIndex(key) {
  need(/^(0|[1-9][0-9]{0,9})$/.test(key))
  const index = Number(key)
  need(index < 4294967295)
  return index
}
function toPropertyKey(value) {
  need(!opaque(value))
  const key = String(value)
  need(acceptableKey(key))
  return key
}
function asObject(value) {
  if (value === null || value === undefined) throw fault('TypeError')
  need(value instanceof ObjectValue) // Primitive boxing and exotic objects are not modeled.
  return value.properties
}

export function runValues(plan) { return executeValues(plan, false) }

export function runValuesFunction(plan, input) {
  need(isPortScalar(input))
  const observations = []
  const result = executeValues(plan, true, input, observations)
  // An explicit JSON scalar result is required for successful composition.
  return finishFunction(result, observations, need)
}

function executeValues(plan, functionPort, input, observations) {
  validate(plan, functionPort)
  let budget = 2048
  let frames = 0
  const tick = () => need(--budget >= 0)
  const resolve = (scopes, key) => {
    for (let i = scopes.length - 1; i >= 0; i--) if (scopes[i].has(key)) return scopes[i].get(key)
    if (key === 'undefined') return { ready: true, mutable: false, value: undefined }
    return null
  }
  const readCell = (cell) => {
    if (!cell?.ready) throw fault('ReferenceError')
    return cell
  }
  const lookup = (scopes,key) => readCell(resolve(scopes,key))
  function evaluate([op, a, l, r], scopes) {
    tick()
    if (op === 'lit') return a
    if(op === 'typeofId'){
      const reference=resolve(scopes,a)
      if(reference===null){
        // Standalone controlled fixture: no ambient/global binding discovery.
        need(a===scopedUnresolvable)
        return 'undefined'
      }
      const value=readCell(reference).value
      return value instanceof Closure?'function':typeof value
    }
    if (op === 'select') return evaluate(evaluate(a, scopes) ? l : r, scopes)
    if (op === 'closure') return new Closure(a, l, scopes)
    if (op === 'call') {
      const callee = evaluate(a, scopes)
      const args = l.map((arg) => evaluate(arg, scopes))
      if (!(callee instanceof Closure)) throw fault('TypeError')
      need(frames < 32)
      frames++
      try {
        body(callee.code, callee.scopes, callee.params.map((name, i) => [name, args[i]]))
        return undefined
      } catch (error) {
        if (error instanceof Abrupt && error.kind === 'return') return error.value
        throw error
      } finally { frames-- }
    }
    if (op === 'array') return new ArrayValue(a.map((element) => evaluate(element, scopes)))
    if (op === 'object') {
      const object = new ObjectValue()
      for (const [key, value] of a) {
        const property = toPropertyKey(evaluate(key, scopes))
        object.properties.set(property, evaluate(value, scopes))
      }
      return object
    }
    if (op === 'member' || op === 'setMember') {
      const receiver = evaluate(a, scopes)
      const key = toPropertyKey(evaluate(l, scopes))
      if (op === 'member') {
        if (receiver instanceof ArrayValue) return key === 'length' ? receiver.elements.length : receiver.elements[arrayIndex(key)]
        return asObject(receiver).get(key)
      }
      const value = evaluate(r, scopes)
      if (receiver instanceof ArrayValue) {
        const index = arrayIndex(key)
        need(index < 16 && index <= receiver.elements.length)
        receiver.elements[index] = value
        return value
      }
      const properties = asObject(receiver)
      need(properties.has(key) || properties.size < 16)
      properties.set(key, value)
      return value
    }
    if (op === 'get') return lookup(scopes, a).value
    if (op === 'assign') {
      const value = evaluate(l, scopes)
      const cell = lookup(scopes, a)
      if (!cell.mutable) throw fault('TypeError')
      cell.value = value
      return value
    }
    const x = evaluate(l, scopes)
    if (a === '&&') return x && evaluate(r, scopes)
    if (a === '||') return x || evaluate(r, scopes)
    if (a === '??') return x ?? evaluate(r, scopes)
    const y = evaluate(r, scopes)
    const result = applyEagerOperator(a, x, y, need)
    need(typeof result !== 'string' || result.length <= 4096)
    return result
  }
  function body(code, outer, parameters = []) {
    const inner = new Map()
    for (const [name, value] of parameters) inner.set(name, { ready: true, mutable: true, value })
    for (const [op, name, mutable] of code) if (op === 'decl') inner.set(name, { mutable, ready: false })
    const scopes = [...outer, inner]
    for (const [op, a, b, c, cleanup] of code) {
      tick()
      if (op === 'decl') Object.assign(inner.get(a), { value: evaluate(c, scopes), ready: true })
      else if (op === 'expr') evaluate(a, scopes)
      else if (op === 'observe') {
        const value = evaluate(a, scopes)
        observeScalar(observations, value, need)
      }
      else if (op === 'return' || op === 'throw') throw new Abrupt(op, evaluate(a, scopes))
      else if (op === 'block') body(a, scopes)
      else if (op === 'if') body(evaluate(a, scopes) ? b : c, scopes)
      else if (op === 'break' || op === 'continue') throw new Abrupt(op)
      else if (op === 'while') {
        while (evaluate(a, scopes)) {
          try { body(b, scopes) } catch (error) {
            if (!(error instanceof Abrupt)) throw error
            if (error.kind === 'break') break
            if (error.kind !== 'continue') throw error
          }
        }
      } else if (op === 'try') {
        function capture(run) {
          try { run(); return completion('normal') } catch (error) {
            if (!(error instanceof Abrupt)) throw error
            return error.completion
          }
        }
        let pending = capture(() => body(a, scopes))
        if (handlerAccepts(pending, c !== null)) {
          const thrown = pending.value
          pending = capture(() => body(c, scopes, b === null ? [] : [[b, thrown]]))
        }
        if (cleanup !== null) pending = afterCleanup(pending, capture(() => body(cleanup, scopes)))
        if (pending.kind !== 'normal') throw new Abrupt(pending.kind, pending.value)
      }
    }
  }
  try { body(plan.code, [], functionPort ? [[plan.parameter, input]] : []); return { kind: 'return', value: undefined } }
  catch (error) {
    if (error instanceof Abrupt) {
      if (error.kind === 'throw' && error.value instanceof LanguageFault)
        return { kind: error.value.name, value: undefined }
      need(!opaque(error.value))
      return { kind: error.kind, value: error.value }
    }
    throw error
  }
}
