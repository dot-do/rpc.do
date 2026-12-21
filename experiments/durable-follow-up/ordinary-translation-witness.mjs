import ts from 'typescript'

// This checker imports neither the linker/lowerer nor the evaluator. It
// attests one selected declaration and one selected emitted callable, not
// the surrounding module, source provenance, or runtime security.
export const ordinaryTranslationWitnessFormat = 'portable-ordinary-translation/1'
export const ordinaryCompletionWitnessFormat = 'portable-ordinary-translation/2'
const check = (condition, reason) => { if (!condition) throw Error(reason) }
const safeName = name => typeof name === 'string' && /^[a-z][a-z0-9]{0,23}$/.test(name) &&
  !['pause', 'observe', 'eval', 'arguments', 'undefined'].includes(name)
const tuple = (value, n) => Array.isArray(value) && value.length === n && Array.from({ length: n }, (_, i) => i).every(i => Object.hasOwn(value, i))
const isShape = (record, keys) => record && typeof record === 'object' && !Array.isArray(record) && Object.keys(record).sort().join() === keys
const identifier = (node, name) => node && ts.isIdentifier(node) && node.text === name

// Source grammar uses its own constructors and lexical environment:
// e ::= decimal | argument | local | e + e | e < e | e ? e : e
// Body ::= const local = e; return e;
// Numbers here are nonnegative decimal literals <=9999, with numeric
// inputs, numeric local binding, boolean guard, and numeric result.
function parseSourceDeclaration(source, module, binding, includeBinders = false) {
  check(typeof source === 'string' && source.length <= 8192 &&
    typeof module === 'string' && /^\.\/[a-z][a-z0-9]{0,23}\.m?js$/.test(module) && safeName(binding),
  'Invalid ordinary translation source selector')
  const file = ts.createSourceFile(module, source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS)
  check(file.parseDiagnostics.length === 0, 'Ordinary translation source parse error')
  const candidates = file.statements.flatMap(stmt => ts.isVariableStatement(stmt) ?
    stmt.declarationList.declarations.filter(d => identifier(d.name, binding)).map(d => [stmt, d]) : [])
  check(candidates.length === 1, 'Expected one ordinary translation source declaration')
  const [statement, declaration] = candidates[0], fn = declaration.initializer
  check(statement.declarationList.declarations.length === 1 && !statement.modifiers?.length &&
    statement.declarationList.flags & ts.NodeFlags.Const && !declaration.type && !declaration.exclamationToken &&
    fn && ts.isArrowFunction(fn) && !fn.modifiers?.length && !fn.type && !fn.typeParameters &&
    fn.parameters.length === 1 && ts.isBlock(fn.body) && fn.body.statements.length === 2,
  'Outside ordinary translation source declaration grammar')
  const [formal] = fn.parameters, [first, last] = fn.body.statements
  const argument = ts.isIdentifier(formal.name) && formal.name.text
  const decl = ts.isVariableStatement(first) && !first.modifiers?.length &&
    first.declarationList.flags & ts.NodeFlags.Const && first.declarationList.declarations.length === 1 &&
    first.declarationList.declarations[0]
  const name = decl && ts.isIdentifier(decl.name) && decl.name.text
  check(safeName(argument) && !formal.type && !formal.dotDotDotToken && !formal.initializer && !formal.questionToken &&
    !formal.modifiers?.length && safeName(name) && new Set([binding, argument, name]).size === 3 &&
    decl.initializer && !decl.type && !decl.exclamationToken,
  'Outside ordinary translation source binding grammar')
  let nodes = 0
  const span = node => [node.getStart(file), node.getEnd()]
  function read(node, localReady, depth = 0) {
    check(depth <= 4 && ++nodes <= 20, 'Ordinary translation source exceeds grammar bounds')
    const make = (rule, type, children = [], value = null) => ({ rule, type, span: span(node), children, value })
    const walk = child => read(child, localReady, depth + 1)
    if (ts.isNumericLiteral(node)) {
      const spelling = node.getText(file)
      check(/^(0|[1-9][0-9]{0,3})$/.test(spelling), 'Outside bounded decimal literal grammar')
      return make('Decimal', 'number', [], Number(spelling))
    }
    if (identifier(node, argument)) return make('Formal', 'number', [], argument)
    if (localReady && identifier(node, name)) return make('ScopedRead', 'number', [], name)
    if (ts.isBinaryExpression(node) && [ts.SyntaxKind.PlusToken, ts.SyntaxKind.LessThanToken].includes(node.operatorToken.kind)) {
      const left = walk(node.left), right = walk(node.right)
      check(left.type === 'number' && right.type === 'number', 'Expected numeric binary premises')
      return node.operatorToken.kind === ts.SyntaxKind.PlusToken ?
        make('Sum', 'number', [left, right]) : make('LessThan', 'boolean', [left, right])
    }
    if (ts.isConditionalExpression(node)) {
      const test = walk(node.condition), yes = walk(node.whenTrue), no = walk(node.whenFalse)
      check(test.type === 'boolean' && yes.type === 'number' && no.type === 'number', 'Expected typed conditional premises')
      return make('Select', 'number', [test, yes, no])
    }
    throw Error('Outside ordinary translation source expression grammar')
  }
  const init = read(decl.initializer, false)
  let result, cleanupReturnSpan
  if (ts.isReturnStatement(last) && last.expression) result = read(last.expression, true)
  else {
    check(ts.isTryStatement(last) && !last.catchClause && last.finallyBlock &&
      last.tryBlock.statements.length === 1 && last.finallyBlock.statements.length === 1,
    'Outside ordinary translation source statement grammar')
    const [attempt] = last.tryBlock.statements, [cleanup] = last.finallyBlock.statements
    check(ts.isThrowStatement(attempt) && attempt.expression && ts.isReturnStatement(cleanup) && cleanup.expression,
      'Expected one numeric throw and finally return')
    cleanupReturnSpan = span(cleanup)
    const thrown = read(attempt.expression, true), returned = read(cleanup.expression, true)
    check(thrown.type === 'number' && returned.type === 'number', 'Expected numeric abrupt and cleanup premises')
    result = { rule: 'TryThrowFinallyReturn', type: 'number', span: span(last), value: null,
      children: [{ rule: 'ThrowValue', type: 'completion', span: span(attempt), value: null, children: [thrown] }, returned] }
  }
  check(init.type === 'number' && result.type === 'number', 'Expected numeric ordinary translation result')
  const tree = { rule: 'ConstantBody', type: 'number', span: span(fn.body), children: [init, result], value: name }
  return includeBinders ? { argument, tree, ...(cleanupReturnSpan ? { cleanupReturnSpan } : {}) } : tree
}

export const projectOrdinaryTranslationSourceWithBinders = (source, { module, binding }) => parseSourceDeclaration(source, module, binding, true)
export const projectOrdinaryTranslationSource = (source, { module, binding }) => parseSourceDeclaration(source, module, binding)

// The target grammar has its own scope, position, and type checks prior to
// relating it to current source. Paths are relative to the emitted descriptor.
function projectTargetTree(tree) {
  let count = 0
  function project(node, path, local, depth = 0, placement = 'expression') {
    const invalid = () => { throw Error('Ordinary translation target relation mismatch at ' + path.join('.')) }
    if (!Array.isArray(node) || depth > 6 || ++count > 24) return invalid()
    const [op, immediate] = node
    if (placement === 'root' && op !== 'let' || placement === 'protected-throw' && op !== 'throw-number') return invalid()
    function make(length, type, value, children = []) {
      if (!tuple(node, length)) return invalid()
      return { op, path, type, value, children }
    }
    const child = (i, env = local, context = 'expression') => project(node[i], [...path, i], env, depth + 1, context)
    if (op === 'let' && placement === 'root' && safeName(immediate) && tuple(node, 4)) {
      const init = child(2), result = child(3, immediate, 'body-result')
      if (init.type !== 'number' || result.type !== 'number') return invalid()
      return make(4, 'number', immediate, [init, result])
    }
    if (op === 'number' && Number.isInteger(immediate) && immediate >= 0 && immediate <= 9999) return make(2, 'number', immediate)
    if (op === 'argument') return make(1, 'number', null)
    if (op === 'local' && local !== null && immediate === local) return make(2, 'number', immediate)
    if (['add', 'less'].includes(op) && tuple(node, 3)) {
      const left = child(1), right = child(2)
      if (left.type !== 'number' || right.type !== 'number') return invalid()
      return make(3, op === 'add' ? 'number' : 'boolean', null, [left, right])
    }
    if (op === 'choose' && tuple(node, 4)) {
      const test = child(1), yes = child(2), no = child(3)
      if (test.type !== 'boolean' || yes.type !== 'number' || no.type !== 'number') return invalid()
      return make(4, 'number', null, [test, yes, no])
    }
    if (op === 'finally-return' && placement === 'body-result' && tuple(node, 3)) {
      const attempt = child(1, local, 'protected-throw'), cleanup = child(2)
      if (attempt.type !== 'completion' || cleanup.type !== 'number') return invalid()
      return make(3, 'number', null, [attempt, cleanup])
    }
    if (op === 'throw-number' && placement === 'protected-throw' && tuple(node, 2)) {
      const thrown = child(1)
      if (thrown.type !== 'number') return invalid()
      return make(2, 'completion', null, [thrown])
    }
    return invalid()
  }
  return project(tree, [1], null, 0, 'root')
}

const corresponding = new Map([
  ['ConstantBody', 'let'], ['Decimal', 'number'], ['Formal', 'argument'], ['ScopedRead', 'local'], ['Sum', 'add'],
  ['LessThan', 'less'], ['Select', 'choose'], ['TryThrowFinallyReturn', 'finally-return'], ['ThrowValue', 'throw-number'],
])
function checkRelation(source, target, rows) {
  check(corresponding.get(source.rule) === target.op && source.type === target.type &&
    (source.rule === 'Formal' || source.value === target.value) && source.children.length === target.children.length,
  'Ordinary translation target relation mismatch at ' + target.path.join('.'))
  rows.push({ rule: source.rule, span: source.span, path: target.path, op: target.op, type: source.type, immediate: source.value })
  source.children.forEach((child, index) => checkRelation(child, target.children[index], rows))
}
export function projectOrdinaryTranslationTarget(envelope, { module, binding }) {
  const cell = module + ':' + binding
  check(Array.isArray(envelope?.modules) && envelope.modules.length <= 64, 'Invalid translation target modules')
  const matches = envelope.modules.filter(item => item?.url === module)
  const steps = matches.length === 1 && matches[0].steps
  check(Array.isArray(steps) && steps.length <= 128, 'Invalid translation target module selection')
  const definitions = steps.map((step, index) => [step, index]).filter(([step]) =>
    Array.isArray(step) && step[1] === cell && ['eval-default-callable', 'write-default-callable'].includes(step[0]))
  const [[declaration, instruction] = []] = definitions
  check(definitions.length === 1 && tuple(declaration, 3) && declaration[0] === 'eval-default-callable' &&
    tuple(declaration[2], 2) && declaration[2][0] === 'bounded-ordinary-expression', 'Invalid selected ordinary translation target')
  return { instruction, tree: projectTargetTree(declaration[2][1]) }
}
function derive(source, envelope, module, binding) {
  const selector = { module, binding }
  const expression = projectOrdinaryTranslationSource(source, selector)
  const { instruction, tree } = projectOrdinaryTranslationTarget(envelope, selector)
  const rows = []
  checkRelation(expression, tree, rows)
  return { format: expression.children[1].rule === 'TryThrowFinallyReturn' ?
    ordinaryCompletionWitnessFormat : ordinaryTranslationWitnessFormat, module, binding, instruction, rows }
}
export const createOrdinaryTranslationWitness = (source, envelope, { module, binding }) => derive(source, envelope, module, binding)

export function verifyOrdinaryTranslationWitness(source, envelope, { module, binding }, witness) {
  const actual = derive(source, envelope, module, binding)
  const equalArray = (a, b) => tuple(b, a.length) && a.every((v, i) => v === b[i])
  check(isShape(witness, 'binding,format,instruction,module,rows') &&
    ['binding', 'format', 'instruction', 'module'].every(key => actual[key] === witness[key]) &&
    tuple(witness.rows, actual.rows.length) && actual.rows.every((row, i) => {
      const supplied = witness.rows[i]
      return isShape(supplied, 'immediate,op,path,rule,span,type') && row.immediate === supplied.immediate && row.op === supplied.op && row.rule === supplied.rule &&
        row.type === supplied.type && equalArray(row.path, supplied.path) && equalArray(row.span, supplied.span)
    }), 'Ordinary translation witness mismatch')
  return actual
}
