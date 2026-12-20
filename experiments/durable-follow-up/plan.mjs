// A narrow TypeScript subset for the follow-up experiment. As in data's
// poc/do-interpreter (3faabf5), the target runs JSON against a host.send port. Admission
// compares exact approved artifacts. This reader is not an arbitrary-code sandbox.
import ts from 'typescript'

const operators = new Set(['===', '!==', '||', '&&'])
const calls = new Map([
  ['request', { arity: 0, kind: 'input', pin: 'request@1' }],
  ['ai.reconnectRequest', { arity: 1, kind: 'judgment', pin: 'ai.reconnectRequest@1' }],
  ['until', { arity: 1, kind: 'wait', pin: 'until@1' }],
  ['opportunities.current', { arity: 1, kind: 'read', pin: 'opportunities.current@1' }],
  ['tasks.findOrCreate', { arity: 1, kind: 'effect', pin: 'tasks.findOrCreate@1' }],
])

// Visit every arm before executing any call. Label each static site within the
// pinned code, so selecting a different arm cannot renumber a later step.
// Keep the original tuple format readable across JSON serialization.
function indexCalls(code) {
  const sites = new Map()
  const counts = new Map()
  function expr(node) {
    const [kind, a, b] = node
    if (kind === 'call') {
      if (!calls.has(a) || calls.get(a).arity !== node.length - 2) throw Error('Unknown step ' + a)
      const n = (counts.get(a) ?? 0) + 1
      counts.set(a, n)
      sites.set(node, a + '#' + n)
      if (node.length === 3) expr(b)
    } else if (operators.has(kind)) {
      expr(a)
      expr(b)
    } else if (kind === '!') expr(a)
    else if (kind !== 'field' && kind !== 'text') throw Error('Unknown expression')
  }
  function block(body) {
    for (const [kind, a, b] of body) {
      switch (kind) {
        case 'bind':
        case 'set':
          expr(b)
          break
        case 'do':
        case 'return':
          expr(a)
          break
        case 'when':
          expr(a)
          expr(b)
          break
        case 'while':
          expr(a)
          block(b)
          break
        default:
          throw Error('Unknown instruction')
      }
    }
  }
  block(code)
  return sites
}

export function compile(source) {
  return compileProgram(source).code
}

export function compileProgram(source) {
  const file = ts.createSourceFile('follow-up.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const statement = file.statements[0]
  let fn = statement && ts.isExpressionStatement(statement) ? statement.expression : statement
  while (fn && ts.isParenthesizedExpression(fn)) fn = fn.expression
  if (
    file.parseDiagnostics.length ||
    file.statements.length !== 1 ||
    !fn ||
    !(ts.isArrowFunction(fn) || ts.isFunctionDeclaration(fn)) ||
    fn.modifiers?.length !== 1 ||
    fn.modifiers[0].kind !== ts.SyntaxKind.AsyncKeyword ||
    fn.name?.text === '$' ||
    fn.asteriskToken ||
    !fn.body ||
    !ts.isBlock(fn.body) ||
    fn.parameters.length > 1 ||
    fn.parameters.some(
      (p) =>
        !ts.isIdentifier(p.name) ||
        p.name.text !== '$' ||
        p.initializer ||
        p.dotDotDotToken ||
        p.questionToken
    )
  ) {
    throw Error('Expected one async function with a block and optional $ context')
  }

  const locations = new Map()
  function expr(node, locals, awaited = false) {
    if (!node) throw Error('Expected a value')
    if (ts.isParenthesizedExpression(node)) return expr(node.expression, locals, awaited)
    if (ts.isAwaitExpression(node)) return expr(node.expression, locals, true)
    if (ts.isStringLiteral(node)) return ['text', node.text]
    if (
      ts.isPropertyAccessExpression(node) &&
      !node.questionDotToken &&
      ts.isIdentifier(node.expression) &&
      locals.has(node.expression.text) &&
      !(node.name.text in Object.prototype) &&
      node.name.text !== 'prototype'
    ) {
      return ['field', node.expression.text, node.name.text]
    }
    if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken)
      return ['!', expr(node.operand, locals)]
    if (ts.isBinaryExpression(node) && operators.has(node.operatorToken.getText()))
      return [node.operatorToken.getText(), expr(node.left, locals), expr(node.right, locals)]
    if (ts.isCallExpression(node) && !node.questionDotToken) {
      const path = node.expression.getText()
      const op = path.slice(2)
      if (!path.startsWith('$.') || calls.get(op)?.arity !== node.arguments.length)
        throw Error('Unknown or repeated step ' + path)
      // Only the direct result of an async return implicitly awaits its call.
      if (!awaited) throw Error('Expected await for ' + path)
      const call = ['call', op, ...node.arguments.map((arg) => expr(arg, locals))]
      const { line, character } = file.getLineAndCharacterOfPosition(node.getStart(file))
      locations.set(call, { line: line + 1, column: character + 1 })
      return call
    }
    throw Error('Unsupported expression ' + node.getText())
  }
  function block(body, locals) {
    return body.statements.map((s) => {
      if (ts.isVariableStatement(s)) {
        const list = s.declarationList
        const variable = list.declarations[0]
        const mode = list.flags & ts.NodeFlags.BlockScoped
        if (
          (mode !== ts.NodeFlags.Const && mode !== ts.NodeFlags.Let) ||
          s.modifiers ||
          list.declarations.length !== 1 ||
          !ts.isIdentifier(variable.name) ||
          variable.name.text === '$' ||
          !variable.initializer ||
          locals.has(variable.name.text)
        )
          throw Error('Expected one new local')
        const value = expr(variable.initializer, locals)
        locals.set(variable.name.text, mode === ts.NodeFlags.Let)
        return ['bind', variable.name.text, value]
      }
      if (ts.isIfStatement(s) && !s.elseStatement && ts.isReturnStatement(s.thenStatement))
        return ['when', expr(s.expression, locals), expr(s.thenStatement.expression, locals, true)]
      if (ts.isWhileStatement(s) && ts.isBlock(s.statement))
        return ['while', expr(s.expression, locals), block(s.statement, new Map(locals))]
      if (ts.isReturnStatement(s)) return ['return', expr(s.expression, locals, true)]
      if (ts.isExpressionStatement(s)) {
        const e = s.expression
        if (
          ts.isBinaryExpression(e) &&
          e.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
          ts.isIdentifier(e.left) &&
          locals.get(e.left.text)
        )
          return ['set', e.left.text, expr(e.right, locals)]
        return ['do', expr(e, locals)]
      }
      throw Error('Unsupported statement ' + s.getText())
    })
  }
  // A final if/else whose arms both return is equivalent to a conditional
  // return and a final return. No additional wire instruction is required.
  const last = fn.body.statements.at(-1)
  let code
  if (last && ts.isIfStatement(last) && last.elseStatement) {
    const returnValue = (arm) => {
      const statement = ts.isBlock(arm) && arm.statements.length === 1 ? arm.statements[0] : arm
      if (!ts.isReturnStatement(statement)) throw Error('Expected one return per terminal branch')
      return statement.expression
    }
    const locals = new Map()
    code = block({ statements: fn.body.statements.slice(0, -1) }, locals)
    code.push(
      ['when', expr(last.expression, locals), expr(returnValue(last.thenStatement), locals, true)],
      ['return', expr(returnValue(last.elseStatement), locals, true)],
    )
  } else {
    code = block(fn.body, new Map())
  }
  if (code.at(-1)?.[0] !== 'return') throw Error('Expected a final return')
  const steps = Array.from(indexCalls(code), ([node, label]) => {
    const op = node[1]
    return { op, label, kind: calls.get(op).kind, ...locations.get(node) }
  })
  const effects = [...new Set(steps.filter((s) => ['judgment', 'effect'].includes(s.kind)).map((s) => s.op))]
  const durable = effects.length > 0 || steps.some((s) => s.kind === 'wait')
  const dependencies = Object.fromEntries(steps.map(({ op }) => [op, calls.get(op).pin]))
  return {
    compiler: 'rpc.do/ts-subset@1+typescript.' + ts.version,
    durable,
    effects,
    steps,
    dependencies,
    code,
  }
}

export async function runPlan(code, host, { steps, onStep }) {
  if (!Number.isSafeInteger(steps) || steps < 0) throw Error('Invalid step budget')
  const sites = indexCalls(code)
  const occurrences = new Map()
  const locals = new Map()
  const tick = () => {
    if (--steps < 0) throw Error('step budget')
    onStep?.()
  }
  async function evaluate(node) {
    tick()
    const [kind, a, b] = node
    switch (kind) {
      case 'text':
        return a
      case 'field':
        return locals.get(a)[b]
      case '!':
        return !(await evaluate(a))
      case '||':
        return (await evaluate(a)) || (await evaluate(b))
      case '&&':
        return (await evaluate(a)) && (await evaluate(b))
      case '===':
        return (await evaluate(a)) === (await evaluate(b))
      case '!==':
        return (await evaluate(a)) !== (await evaluate(b))
      case 'call': {
        const args = b === undefined ? [] : [await evaluate(b)]
        const label = sites.get(node)
        const occurrence = (occurrences.get(label) ?? 0) + 1
        occurrences.set(label, occurrence)
        const [reply] = await host.send([{ op: a, args, label, occurrence }])
        if (!reply.ok) throw Error('Step failed ' + a)
        return reply.value
      }
      default:
        throw Error('Unknown expression')
    }
  }
  async function block(body) {
    for (const [kind, a, b] of body) {
      tick()
      switch (kind) {
        case 'bind':
        case 'set':
          locals.set(a, await evaluate(b))
          break
        case 'do':
          await evaluate(a)
          break
        case 'when':
          if (await evaluate(a)) return { ok: true, value: await evaluate(b) }
          break
        case 'while':
          while (await evaluate(a)) {
            const result = await block(b)
            if (result) return result
          }
          break
        case 'return':
          return { ok: true, value: await evaluate(a) }
        default:
          throw Error('Unknown instruction')
      }
    }
  }
  const result = await block(code)
  if (!result) throw Error('No return value')
  return result
}
