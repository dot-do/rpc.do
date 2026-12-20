// Worker-side reader for the two admitted follow-up artifacts. Lower the
// entire plan before dispatch. Only original tree nodes cost a tick, even
// when a branch needs several stack operations or skips part of the tree.
const ports = new Map([
  ['request', 'input'],
  ['ai.reconnectRequest', 'judgment'],
  ['until', 'wait'],
  ['opportunities.current', 'read'],
  ['tasks.findOrCreate', 'effect'],
])

function requirePlan(ok) {
  if (!ok) throw Error('Unsupported workflow plan')
}

function lower(plan) {
  requirePlan(plan?.format === 'program/1' && plan.reader === 'follow-up/1')
  requirePlan(['follow-up@1', 'follow-up@2'].includes(plan.rev) && plan.durable === true)
  requirePlan(Array.isArray(plan.code) && plan.code.at(-1)?.[0] === 'return')
  requirePlan(Array.isArray(plan.steps) && plan.steps.length === ports.size)
  requirePlan(
    Array.isArray(plan.effects) &&
      plan.effects.length === 2 &&
      plan.effects[0] === 'ai.reconnectRequest' &&
      plan.effects[1] === 'tasks.findOrCreate'
  )
  const tape = []
  const names = new Set()
  const seen = new Set()

  function emit(node, statement = false) {
    requirePlan(Array.isArray(node))
    const [op, a, b] = node
    const unary = ['text', '!', 'do', 'return'].includes(op) || (op === 'call' && a === 'request')
    requirePlan(node.length === (unary ? 2 : 3))
    requirePlan(statement === ['bind', 'do', 'when', 'return'].includes(op))
    tape.push(['tick'])
    switch (op) {
      case 'text':
        requirePlan(typeof a === 'string')
        break
      case 'field':
        requirePlan(names.has(a) && typeof b === 'string' && !(b in Object.prototype) && b !== 'prototype')
        break
      case 'bind':
        requirePlan(typeof a === 'string' && !names.has(a))
        emit(b)
        names.add(a)
        break
      case 'call': {
        const site = plan.steps[seen.size]
        requirePlan(ports.has(a) && !seen.has(a) && site?.op === a && site.kind === ports.get(a))
        requirePlan(site.label === a + '#1' && plan.dependencies?.[a] === a + '@1')
        seen.add(a)
        if (!unary) emit(b)
        tape.push(['call', a, site.label])
        return
      }
      case 'when':
      case '||': {
        emit(a)
        const jump = [op]
        tape.push(jump)
        emit(b)
        if (op === 'when') tape.push(['return'])
        jump.push(tape.length)
        return
      }
      case '===':
      case '!==':
        emit(a)
        emit(b)
        break
      case '!':
      case 'do':
      case 'return':
        emit(a)
        break
      default:
        throw Error('Unsupported workflow instruction')
    }
    if (op === 'field') tape.push([op, a, b])
    else if (op === 'text' || op === 'bind') tape.push([op, a])
    else tape.push([op])
  }

  for (const statement of plan.code) emit(statement, true)
  requirePlan(seen.size === plan.steps.length)
  return tape
}

export async function runWorkflowPlan(plan, host, { steps, onStep }) {
  if (!Number.isSafeInteger(steps) || steps < 0) throw Error('Invalid step budget')
  const tape = lower(plan)
  const stack = []
  const locals = new Map()
  let pc = 0
  while (pc < tape.length) {
    const [op, a, b] = tape[pc++]
    switch (op) {
      case 'tick':
        if (--steps < 0) throw Error('step budget')
        onStep?.()
        break
      case 'text':
        stack.push(a)
        break
      case 'field':
        stack.push(locals.get(a)[b])
        break
      case 'bind':
        locals.set(a, stack.pop())
        break
      case 'call': {
        // This subset has no loops. Every admitted label occurs at most once.
        const args = a === 'request' ? [] : [stack.pop()]
        const [reply] = await host.send([{ op: a, args, label: b, occurrence: 1 }])
        if (!reply.ok) throw Error('Step failed ' + a)
        stack.push(reply.value)
        break
      }
      case 'when':
        if (!stack.pop()) pc = a
        break
      case '||':
        if (stack.at(-1)) pc = a
        else stack.pop()
        break
      case '===':
      case '!==': {
        const right = stack.pop()
        const left = stack.pop()
        stack.push(op === '===' ? left === right : left !== right)
        break
      }
      case '!':
        stack.push(!stack.pop())
        break
      case 'do':
        stack.pop()
        break
      case 'return':
        return { ok: true, value: stack.pop() }
    }
  }
  throw Error('No return value')
}
