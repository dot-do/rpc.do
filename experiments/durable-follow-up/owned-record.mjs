import ts from 'typescript'

export const ownedRecordGraphFormat = 'portable-esm-owned-record/1'
export const ownedRecordAliasGraphFormat = 'portable-esm-owned-record/2'
export const ownedRecordName = name => typeof name === 'string' && /^[A-Za-z][A-Za-z0-9]{0,23}$/.test(name) &&
  !['observe', 'pause', 'arguments', 'eval', 'undefined'].includes(name)
const dangerous = new Set(['__proto__', 'prototype', 'constructor', 'toString', 'valueOf', 'hasOwnProperty',
  'isPrototypeOf', 'propertyIsEnumerable', 'toLocaleString', '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__'])
const validString = value => typeof value === 'string' && /^[A-Za-z0-9_]{1,24}$/.test(value) && !dangerous.has(value)
const validNumber = value => Number.isInteger(value) && value >= 0 && value <= 9999 && !Object.is(value, -0)
export const ownedRecordKey = value => validNumber(value) || validString(value)
const check = (ok, reason = 'Unsupported owned record syntax') => { if (!ok) throw Error(reason) }
const tuple = (a, n) => Array.isArray(a) && a.length === n &&
  Array.from({ length: n }, (_, i) => i).every(i => Object.hasOwn(a, i))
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
export function validOwnedProgram(body) {
  let nodes = 0
  function valid(node, depth = 0, definite = false) {
    if (depth > 3 || ++nodes > 32 || !Array.isArray(node)) return false
    if (validOwnedScalarLiteral(node)) return true
    // A property read can be absent; do not let that value introduce
    // implicit ToPropertyKey coercion. A nested assignment can be a key
    // only if its result is structurally known to be a bounded scalar.
    if (node[0] === 'get') return !definite && tuple(node, 2) && valid(node[1], depth + 1, true)
    return node[0] === 'set' && tuple(node, 3) && valid(node[1], depth + 1, true) &&
      valid(node[2], depth + 1, definite)
  }
  return Array.isArray(body) && body.length >= 1 && body.length <= 8 && Array.from(body).every(row =>
    Array.isArray(row) && (row[0] === 'set' ? valid(row) : tuple(row, 2) && row[0] === 'note' && valid(row[1])))
}
function lowerIife(expression) {
  if (!plainCall(expression)) return null
  const fn = unwrap(expression.expression)
  if (!(ts.isFunctionExpression(fn) || ts.isArrowFunction(fn))) return null
  check(!fn.name && !fn.asteriskToken && !fn.modifiers?.length && !fn.typeParameters && !fn.type &&
    fn.parameters.length === 1 && ts.isBlock(fn.body) && expression.arguments.length === 1, 'Invalid owned lexical record call')
  const [parameter] = fn.parameters, alias = identifier(parameter.name)
  check(!parameter.modifiers?.length && !parameter.dotDotDotToken && !parameter.questionToken && !parameter.initializer && !parameter.type)
  const supplied = expression.arguments[0]
  let binding, mode
  if (ts.isIdentifier(supplied)) {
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
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const ref = member(node.left)
      check(ref?.[0] === alias, 'Record mutation must target the lexical argument')
      return ['set', key(ref[1], depth), lower(node.right, depth + 1)]
    }
    const ref = member(node)
    check(ref?.[0] === alias, 'Record expression must be scoped to the lexical argument')
    return ['get', key(ref[1], depth)]
  }
  const body = fn.body.statements.map(stmt => {
    check(ts.isExpressionStatement(stmt), 'Unsupported owned lexical record statement')
    const e = stmt.expression
    return plainCall(e) && named(e.expression, 'observe') && e.arguments.length === 1 ? ['note', lower(e.arguments[0])] : lower(e)
  })
  check(validOwnedProgram(body), 'Invalid bounded owned record program')
  return ['owned-record-iife', binding, mode, body]
}
function projection(node) {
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
export function compileOwnedRecordGraph(sources, entry, aliases = false) {
  const entries = Object.entries(sources)
  check(path(entry) && entries.length > 0 && entries.length <= 8, 'Invalid owned record modules')
  const modules = entries.map(([url, source]) => {
    check(path(url) && typeof source === 'string' && source.length <= 4096)
    const file = ts.createSourceFile(url, source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS)
    check(file.parseDiagnostics.length === 0 && file.statements.length <= 32, 'Invalid owned record source')
    const imports = [], bindings = [], steps = [], exports = [], requests = [], namespaceImports = [], effectImports = []
    const recordNames = new Set()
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
      } else if (ts.isVariableStatement(stmt)) {
        const d = stmt.declarationList, flags = d.flags & ts.NodeFlags.BlockScoped
        const mods = stmt.modifiers ?? []
        check(mods.length === 0 || mods.length === 1 && mods[0].kind === ts.SyntaxKind.ExportKeyword)
        check([0, ts.NodeFlags.Let, ts.NodeFlags.Const].includes(flags))
        for (const decl of d.declarations) {
          check(!decl.type && !decl.exclamationToken)
          const name = identifier(decl.name), init = decl.initializer
          bindings.push([name, flags !== ts.NodeFlags.Const, mods.length === 1])
          if (!flags) {
            check(!init, 'Owned var declarations do not accept inline initializers')
            recordNames.add(name)
            steps.push(['owned-record-def', name, 'var'])
          } else if (emptyObject(init)) {
            check(flags === ts.NodeFlags.Const, 'Lexical record binding must be const')
            recordNames.add(name)
            steps.push(['owned-record-def', name, 'empty'])
          } else if (aliases && flags === ts.NodeFlags.Const && ts.isIdentifier(init ?? decl) && recordNames.has(init.text)) {
            recordNames.add(name)
            steps.push(['owned-record-alias', name, init.text])
          } else steps.push(['init', name, projection(init)])
        }
      } else {
        check(ts.isExpressionStatement(stmt), 'Unsupported owned record module statement')
        const expr = stmt.expression
        const iife = lowerIife(expr)
        if (iife) steps.push(iife)
        else if (plainCall(expr) && named(expr.expression, 'observe') && expr.arguments.length === 1)
          steps.push(['observe', projection(expr.arguments[0])])
        else {
          check(ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.EqualsToken)
          steps.push(['write', identifier(expr.left), projection(expr.right)])
        }
      }
    }
    return { url, imports, bindings, steps, exports, requests, namespaceImports, effectImports }
  })
  return { format: aliases ? ownedRecordAliasGraphFormat : ownedRecordGraphFormat, entry, modules }
}

export function createOwnedRecordHeap() {
  const storage = new WeakMap()
  const isHandle = handle => storage.has(handle)
  const make = () => { const ref = Object.freeze({}); storage.set(ref, new Map()); return ref }
  function fields(ref) {
    const object = storage.get(ref)
    if (!object) throw new TypeError('Invalid owned record reference')
    return object
  }
  function read(ref, key) {
    if (!ownedRecordKey(key)) throw new TypeError('Invalid owned record key')
    return fields(ref).get(String(key))
  }
  function execute(ref, body, note, write) {
    check(validOwnedProgram(body), 'Invalid bounded owned record program')
    const record = fields(ref)
    function evaluate([op, a, b]) {
      if (op === 'number' || op === 'owned-string') return a
      if (op === 'get') return read(ref, evaluate(a))
      const raw = evaluate(a)
      if (!ownedRecordKey(raw)) throw new TypeError('Invalid owned record key')
      const key = String(raw), value = evaluate(b)
      if (record.size >= 24 && !record.has(key)) throw Error('Owned record limit exceeded')
      record.set(key, value)
      write(key, value)
      return value
    }
    for (const row of body) if (row[0] === 'note') note(evaluate(row[1])); else evaluate(row)
  }
  return { make, isHandle, read, execute, inspect: ref => [...fields(ref)].map(([key, value]) =>
    [key, value === undefined ? { kind: 'undefined' } : { kind: typeof value, value }]) }
}
