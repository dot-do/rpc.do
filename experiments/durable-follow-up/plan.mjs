// An intentionally narrow compiler for the trusted follow-up fixture.
// The only accepted wire artifact is the one registered by the owner.
import ts from 'typescript'

const operators = new Set(['===', '!==', '||'])
const calls = new Map([
  ['request', 0],
  ['ai.reconnectRequest', 1],
  ['until', 1],
  ['opportunities.current', 1],
  ['tasks.findOrCreate', 1],
])

export function compile(source) {
  const file = ts.createSourceFile('follow-up.js', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
  const arrow = file.statements[0]?.expression?.expression
  if (
    file.parseDiagnostics.length ||
    file.statements.length !== 1 ||
    !arrow ||
    !ts.isArrowFunction(arrow) ||
    !ts.isBlock(arrow.body) ||
    arrow.parameters.length
  ) {
    throw Error('Expected one parenthesized arrow function with a block')
  }
  const locals = new Set()
  const used = new Set()
  function expr(node) {
    if (ts.isAwaitExpression(node)) return expr(node.expression)
    if (ts.isStringLiteral(node)) return ['text', node.text]
    if (
      ts.isPropertyAccessExpression(node) &&
      !node.questionDotToken &&
      ts.isIdentifier(node.expression) &&
      locals.has(node.expression.text)
    ) {
      return ['field', node.expression.text, node.name.text]
    }
    if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken)
      return ['!', expr(node.operand)]
    if (ts.isBinaryExpression(node) && operators.has(node.operatorToken.getText()))
      return [node.operatorToken.getText(), expr(node.left), expr(node.right)]
    if (ts.isCallExpression(node) && !node.questionDotToken) {
      const path = node.expression.getText()
      const op = path.slice(2)
      if (!path.startsWith('$.') || calls.get(op) !== node.arguments.length || used.has(op))
        throw Error('Unknown or repeated step ' + path)
      used.add(op)
      return ['call', op, ...node.arguments.map(expr)]
    }
    throw Error('Unsupported expression ' + node.getText())
  }
  return arrow.body.statements.map((s) => {
    if (ts.isVariableStatement(s)) {
      const list = s.declarationList
      const variable = list.declarations[0]
      if (
        !(list.flags & ts.NodeFlags.Const) ||
        list.declarations.length !== 1 ||
        !ts.isIdentifier(variable.name) ||
        !variable.initializer ||
        locals.has(variable.name.text)
      )
        throw Error('Expected one new constant')
      const value = expr(variable.initializer)
      locals.add(variable.name.text)
      return ['bind', variable.name.text, value]
    }
    if (ts.isIfStatement(s) && !s.elseStatement && ts.isReturnStatement(s.thenStatement))
      return ['when', expr(s.expression), expr(s.thenStatement.expression)]
    if (ts.isReturnStatement(s)) return ['return', expr(s.expression)]
    if (ts.isExpressionStatement(s)) return ['do', expr(s.expression)]
    throw Error('Unsupported statement ' + s.getText())
  })
}

export async function runPlan(code, host, { steps }) {
  const locals = new Map()
  const tick = () => {
    if (--steps < 0) throw Error('step budget')
  }
  async function evaluate([kind, a, b]) {
    tick()
    switch (kind) {
      case 'text':
        return a
      case 'field':
        return locals.get(a)[b]
      case '!':
        return !(await evaluate(a))
      case '||':
        return (await evaluate(a)) || (await evaluate(b))
      case '===':
        return (await evaluate(a)) === (await evaluate(b))
      case '!==':
        return (await evaluate(a)) !== (await evaluate(b))
      case 'call': {
        const args = b === undefined ? [] : [await evaluate(b)]
        const [reply] = await host.send([{ op: a, args }])
        if (!reply.ok) throw Error('Step failed ' + a)
        return reply.value
      }
      default:
        throw Error('Unknown expression')
    }
  }
  for (const [kind, a, b] of code) {
    tick()
    switch (kind) {
      case 'bind':
        locals.set(a, await evaluate(b))
        break
      case 'do':
        await evaluate(a)
        break
      case 'when':
        if (await evaluate(a)) return { ok: true, value: await evaluate(b) }
        break
      case 'return':
        return { ok: true, value: await evaluate(a) }
      default:
        throw Error('Unknown instruction')
    }
  }
  throw Error('No return value')
}
