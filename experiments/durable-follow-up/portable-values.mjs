import ts from 'typescript'

// Closed experimental ECMAScript subset: no host effects, dynamic access or native eval.
const ops = new Set(['+', '-', '*', '/', '%', '===', '!==', '<', '<=', '>', '>=', '&&', '||', '??'])
const id = /^[a-z][a-z0-9]{0,15}$/
const keyword = new Set('await break case catch class const continue debugger default delete do else enum export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield eval arguments'.split(' '))
const validId = (n) => typeof n === 'string' && id.test(n) && !keyword.has(n)
const format = 'portable-values/2'
const need = (ok) => { if (!ok) throw new Error('Outside portable values profile') }
const isString = (v) => typeof v === 'string' && v.length <= 128
const primitive = (v) => v === null || typeof v === 'boolean' || isString(v) ||
  typeof v === 'number' && Number.isFinite(v) && !Object.is(v, -0)

export function lowerValues(source) {
  need(typeof source === 'string' && source.length <= 4096)
  const file = ts.createSourceFile('fixture.mjs', source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS)
  need(file.parseDiagnostics.length === 0 && file.statements.length === 1)
  const [fn] = file.statements
  need(ts.isFunctionDeclaration(fn) && fn.name?.text === 'run' &&
    fn.modifiers?.length === 1 && fn.modifiers[0].kind === ts.SyntaxKind.ExportKeyword &&
    !fn.asteriskToken && !fn.type && !fn.typeParameters && !fn.parameters.length && fn.body)
  const name = (n) => { need(n && ts.isIdentifier(n) && validId(n.text)); return n.text }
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
    if (ts.isIdentifier(n)) return ['get', name(n)]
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
    if (ts.isBinaryExpression(n)) {
      const operator = n.operatorToken.getText()
      if (operator === '=') return ['assign', name(n.left), expr(n.right, d + 1)]
      need(ops.has(operator))
      // JS prohibits mixing bare ?? with && or ||, even on a skipped branch.
      const bare = (x) => ts.isBinaryExpression(x) && x.operatorToken.getText()
      const nested = [bare(n.left), bare(n.right)]
      need(operator !== '??' || !nested.some((x) => x === '&&' || x === '||'))
      need((operator !== '&&' && operator !== '||') || !nested.includes('??'))
      return ['binary', operator, expr(n.left, d + 1), expr(n.right, d + 1)]
    }
    throw new Error('Outside portable values profile')
  }
  function block(n, d) {
    need(ts.isBlock(n) && d < 32)
    return n.statements.map((s) => {
      if (ts.isBlock(s)) return ['block', block(s, d + 1)]
      if (ts.isVariableStatement(s)) {
        const l = s.declarationList
        need(!s.modifiers?.length && l.declarations.length === 1 && [ts.NodeFlags.Let, ts.NodeFlags.Const].includes(l.flags & ts.NodeFlags.BlockScoped))
        const [v] = l.declarations
        need(!v.type && !v.exclamationToken)
        return ['decl', name(v.name), Boolean(l.flags & ts.NodeFlags.Let), expr(v.initializer, d + 1)]
      }
      if (ts.isReturnStatement(s)) return ['return', expr(s.expression, d + 1)]
      if (ts.isThrowStatement(s)) return ['throw', expr(s.expression, d + 1)]
      if (ts.isExpressionStatement(s)) return ['expr', expr(s.expression, d + 1)]
      if (ts.isIfStatement(s)) return ['if', expr(s.expression, d + 1), block(s.thenStatement, d + 1), s.elseStatement ? block(s.elseStatement, d + 1) : []]
      if (ts.isTryStatement(s)) {
        need(!s.finallyBlock && s.catchClause?.variableDeclaration && !s.catchClause.variableDeclaration.type)
        return ['try', block(s.tryBlock, d + 1), name(s.catchClause.variableDeclaration.name), block(s.catchClause.block, d + 1)]
      }
      throw new Error('Outside portable values profile')
    })
  }
  const plan = { format, code: block(fn.body, 0) }
  validate(plan)
  return plan
}

function validate(plan) {
  need(plan?.format === format && Object.keys(plan).sort().join() === 'code,format')
  let budget = 256
  const tick = (d) => need(--budget >= 0 && d < 32)
  function e(v, d) {
    tick(d); need(Array.isArray(v))
    const [op, a, b, c] = v
    if (op === 'lit') need(v.length === 2 && primitive(a))
    else if (op === 'get') need(v.length === 2 && validId(a))
    else if (op === 'assign') { need(v.length === 3 && validId(a)); e(b, d + 1) }
    else if (op === 'binary') { need(v.length === 4 && ops.has(a)); e(b, d + 1); e(c, d + 1) }
    else if (op === 'closure') {
      need(v.length === 3 && Array.isArray(a) && a.length <= 2 && a.every(validId) && new Set(a).size === a.length)
      blockCheck(b, d + 1, a)
    } else if (op === 'call') {
      need(v.length === 3 && Array.isArray(b) && b.length <= 2)
      e(a, d + 1); for (const arg of b) e(arg, d + 1)
    } else need(false)
  }
  function blockCheck(v, d, parameters = []) {
    tick(d); need(Array.isArray(v))
    const names = new Set(parameters)
    for (const s of v) {
      tick(d); need(Array.isArray(s))
      const [op, x, y, z] = s
      if (op === 'decl') { need(s.length === 4 && validId(x) && !names.has(x) && typeof y === 'boolean'); names.add(x); e(z, d + 1) }
      else if (['return', 'throw', 'expr'].includes(op)) { need(s.length === 2); e(x, d + 1) }
      else if (op === 'block') { need(s.length === 2); blockCheck(x, d + 1) }
      else if (op === 'if') { need(s.length === 4); e(x, d + 1); blockCheck(y, d + 1); blockCheck(z, d + 1) }
      else if (op === 'try') { need(s.length === 4 && validId(y)); blockCheck(x, d + 1); blockCheck(z, d + 1, [y]) }
      else need(false)
    }
  }
  blockCheck(plan.code, 0)
}

class Abrupt {
  constructor(kind, value) { this.kind = kind; this.value = value }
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
const opaque = (value) => value instanceof Closure || value instanceof LanguageFault

export function runValues(plan) {
  validate(plan)
  let budget = 2048
  let frames = 0
  const tick = () => need(--budget >= 0)
  const lookup = (scopes, key) => {
    for (let i = scopes.length - 1; i >= 0; i--) if (scopes[i].has(key)) {
      const cell = scopes[i].get(key)
      if (!cell.ready) throw fault('ReferenceError')
      return cell
    }
    if (key === 'undefined') return { ready: true, mutable: false, value: undefined }
    throw fault('ReferenceError')
  }
  function evaluate([op, a, l, r], scopes) {
    tick()
    if (op === 'lit') return a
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
    // Identity and truthiness need no object-to-primitive coercion.
    need(a === '===' || a === '!==' || !(opaque(x) || opaque(y)))
    switch (a) {
      case '+': {
        const value = x + y
        need(typeof value !== 'string' || value.length <= 4096)
        return value
      }
      case '-': return x - y
      case '*': return x * y
      case '/': return x / y
      case '%': return x % y
      case '===': return x === y
      case '!==': return x !== y
      case '<': return x < y
      case '<=': return x <= y
      case '>': return x > y
      case '>=': return x >= y
    }
  }
  function body(code, outer, parameters = []) {
    const inner = new Map()
    for (const [name, value] of parameters) inner.set(name, { ready: true, mutable: true, value })
    for (const [op, name, mutable] of code) if (op === 'decl') inner.set(name, { mutable, ready: false })
    const scopes = [...outer, inner]
    for (const [op, a, b, c] of code) {
      tick()
      if (op === 'decl') Object.assign(inner.get(a), { value: evaluate(c, scopes), ready: true })
      else if (op === 'expr') evaluate(a, scopes)
      else if (op === 'return' || op === 'throw') throw new Abrupt(op, evaluate(a, scopes))
      else if (op === 'block') body(a, scopes)
      else if (op === 'if') body(evaluate(a, scopes) ? b : c, scopes)
      else if (op === 'try') {
        try { body(a, scopes) } catch (error) {
          // JS abrupt throw completions are catchable; validation/resource
          // errors are outside the modeled language and must escape.
          if (!(error instanceof Abrupt) || error.kind !== 'throw') throw error
          body(c, scopes, [[b, error.value]])
        }
      }
    }
  }
  try { body(plan.code, []); return { kind: 'return', value: undefined } }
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
