import ts from 'typescript'

export const pauseFormat = 'portable-await-fixture/2'
const need = (ok) => { if (!ok) throw Error('Outside the portable await profile') }
const numeric = (v) => Number.isSafeInteger(v) && Math.abs(v) <= 1_000_000 && !Object.is(v, -0)
const validLabel = (v) => typeof v === 'string' && /^[a-z][a-z0-9-]{0,15}$/.test(v)
const unary = new Set(['push', 'await'])
const binary = new Set(['+', '-'])

export function lowerPause(source) {
  need(typeof source === 'string' && source.length <= 1024)
  const file = ts.createSourceFile('pause-fixture.mjs', source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS)
  need(!file.parseDiagnostics.length && file.statements.length === 1)
  const [fn] = file.statements
  need(ts.isFunctionDeclaration(fn) && fn.name?.text === 'run' && !fn.asteriskToken &&
    !fn.type && !fn.typeParameters && fn.parameters.length === 0 &&
    fn.modifiers?.map((m) => m.kind).join() === [ts.SyntaxKind.ExportKeyword, ts.SyntaxKind.AsyncKeyword].join() &&
    fn.body?.statements.length === 1)
  function emit(instructions, n, depth) {
    need(n && depth <= 16 && instructions.length < 40)
    if (ts.isParenthesizedExpression(n)) return emit(instructions, n.expression, depth + 1)
    if (ts.isNumericLiteral(n)) {
      need(/^(0|[1-9][0-9]{0,5})$/.test(n.getText()) && numeric(Number(n.text)))
      instructions.push(['push', Number(n.text)])
    } else if (ts.isBinaryExpression(n)) {
      const op = n.operatorToken.getText()
      need(binary.has(op))
      emit(instructions, n.left, depth + 1)
      emit(instructions, n.right, depth + 1)
      instructions.push([op])
    } else if (ts.isAwaitExpression(n)) {
      const call = n.expression
      need(ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments &&
        ts.isIdentifier(call.expression) && call.expression.text === 'pause' && call.arguments.length === 1 &&
        ts.isStringLiteral(call.arguments[0]) && validLabel(call.arguments[0].text))
      instructions.push(['await', call.arguments[0].text])
    } else need(false)
  }
  function statements(items, isCleanup) {
    need(items.length > 0 && items.length <= 8)
    const code = []
    for (const [i, stmt] of items.entries()) {
      if (ts.isExpressionStatement(stmt) && isCleanup) {
        emit(code, stmt.expression, 0)
        code.push(['drop'])
      } else {
        need(i === items.length - 1 && (ts.isReturnStatement(stmt) || ts.isThrowStatement(stmt)))
        emit(code, stmt.expression, 0)
        code.push([ts.isReturnStatement(stmt) ? 'return' : 'throw'])
      }
    }
    return code
  }
  const [last] = fn.body.statements
  const protectedBlock = ts.isTryStatement(last)
  if (protectedBlock) need(!last.catchClause && last.finallyBlock)
  const instructions = statements(protectedBlock ? last.tryBlock.statements : [last], false)
  const cleanup = protectedBlock ? statements(last.finallyBlock.statements, true) : null
  const plan = { format: pauseFormat, instructions, cleanup }
  validatePlan(plan)
  return plan
}

const exact = (obj, keys) => obj && typeof obj === 'object' && Object.keys(obj).sort().join() === keys

function validatePlan(plan) {
  need(exact(plan, 'cleanup,format,instructions') && plan.format === pauseFormat)
  function block(rows, isCleanup) {
    need(Array.isArray(rows) && rows.length >= 2 && rows.length <= 42)
    let depth = 0
    for (const [i, row] of rows.entries()) {
      need(Array.isArray(row) && (row.length === 1 || row.length === 2))
      const [op, arg] = row
      if (unary.has(op)) {
        need(row.length === 2 && (op === 'push' ? numeric(arg) : validLabel(arg)))
        depth++
      } else if (binary.has(op)) {
        need(row.length === 1 && depth >= 2)
        depth--
      } else if (op === 'drop' && isCleanup) {
        need(row.length === 1 && depth === 1)
        depth--
      } else {
        need((op === 'return' || op === 'throw') && i === rows.length - 1 && row.length === 1 && depth === 1)
        depth--
      }
    }
    need(depth === 0 && ['return', 'throw', ...(isCleanup ? ['drop'] : [])].includes(rows.at(-1)[0]))
  }
  block(plan.instructions, false)
  if (plan.cleanup !== null) block(plan.cleanup, true)
}

function validateAnswer(answer, step) {
  need(exact(answer, 'kind,step,value') && answer.step === step &&
    (answer.kind === 'resolve' ? numeric(answer.value) :
      answer.kind === 'reject' && typeof answer.value === 'string' && answer.value.length <= 80))
}

// Execution uses a bounded explicit PC and operand stack. A checkpoint stores
// settled replies (and an exact plan pin); deterministic replay reconstructs
// the stack without repeating any host operations. Authentication of replies
// and storage of checkpoints are outside this closed fixture.
function drive(plan, replies) {
  let used = 0
  function runBlock(rows, offset) {
    const stack = []
    for (let pc = 0; pc < rows.length; pc++) {
      const [op, arg] = rows[pc]
      if (op === 'push') stack.push(arg)
      else if (op === 'await') {
        const step = pc + offset
        if (used === replies.length) return { kind: 'pause', step, label: arg }
        const answer = replies[used++]
        validateAnswer(answer, step)
        if (answer.kind === 'reject') return { kind: 'throw', value: answer.value }
        stack.push(answer.value)
      } else if (binary.has(op)) {
        const right = stack.pop()
        const left = stack.pop()
        const value = op === '+' ? left + right : left - right
        need(numeric(value))
        stack.push(value)
      } else if (op === 'drop') stack.pop()
      else return { kind: op, value: stack.pop() }
    }
    return { kind: 'normal' }
  }
  const pending = runBlock(plan.instructions, 0)
  if (pending.kind === 'pause') return pending
  let result = pending
  if (plan.cleanup !== null) {
    const cleanup = runBlock(plan.cleanup, plan.instructions.length)
    if (cleanup.kind === 'pause') return cleanup
    if (cleanup.kind !== 'normal') result = cleanup
  }
  need(used === replies.length)
  return result
}

const pin = (plan) => JSON.stringify([plan.format, plan.instructions, plan.cleanup])
function checkpointed(result, plan, replies) {
  if (result.kind !== 'pause') return result
  return { ...result, checkpoint: { format: pauseFormat, plan: pin(plan), replies } }
}
export function startPause(plan) {
  validatePlan(plan)
  return checkpointed(drive(plan, []), plan, [])
}
export function resumePause(plan, checkpoint, answer) {
  validatePlan(plan)
  need(exact(checkpoint, 'format,plan,replies') && checkpoint.format === pauseFormat &&
    checkpoint.plan === pin(plan) && Array.isArray(checkpoint.replies) && checkpoint.replies.length <= 84)
  const previous = drive(plan, checkpoint.replies)
  need(previous.kind === 'pause')
  validateAnswer(answer, previous.step)
  const replies = [...checkpoint.replies, { kind: answer.kind, step: answer.step, value: answer.value }]
  return checkpointed(drive(plan, replies), plan, replies)
}
