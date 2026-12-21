import ts from 'typescript'

// This checker imports neither the linker/lowerer nor the evaluator. It
// attests one selected declaration and one selected emitted callable, not
// the surrounding module, source provenance, or runtime security.
export const ordinaryTranslationWitnessFormat = 'portable-ordinary-translation/1'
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
function parseSourceDeclaration(source, module, binding) {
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
    decl.initializer && !decl.type && !decl.exclamationToken && ts.isReturnStatement(last) && last.expression,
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
  const init = read(decl.initializer, false), result = read(last.expression, true)
  check(init.type === 'number' && result.type === 'number', 'Expected numeric ordinary translation result')
  return { rule: 'ConstantBody', type: 'number', span: span(fn.body), children: [init, result], value: name }
}

// The relation below independently checks every target subtree, ordering,
// type premise, and binder. Paths are relative to the descriptor, not the
// surrounding linked module. Source rule names and wire op names are separate.
function checkRelation(source, target, path, rows) {
  const { rule, children, value } = source
  function matches(op, length, childSlots, immediate) {
    check(tuple(target, length) && target[0] === op && (immediate === undefined || target[1] === immediate),
      'Ordinary translation target relation mismatch at ' + path.join('.'))
    rows.push({ rule, span: source.span, path, op, type: source.type, immediate: value })
    childSlots.forEach((slot, i) => checkRelation(children[i], target[slot], [...path, slot], rows))
  }
  switch (rule) {
    case 'ConstantBody': return matches('let', 4, [2, 3], value)
    case 'Decimal': return matches('number', 2, [], value)
    case 'Formal': return matches('argument', 1, [])
    case 'ScopedRead': return matches('local', 2, [], value)
    case 'Sum': return matches('add', 3, [1, 2])
    case 'LessThan': return matches('less', 3, [1, 2])
    case 'Select': return matches('choose', 4, [1, 2, 3])
    default: throw Error('Unknown ordinary source rule')
  }
}
function derive(source, envelope, module, binding) {
  const expression = parseSourceDeclaration(source, module, binding)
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
  const rows = []
  checkRelation(expression, declaration[2][1], [1], rows)
  return { format: ordinaryTranslationWitnessFormat, module, binding, instruction, rows }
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
