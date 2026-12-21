import ts from 'typescript'
import { admitLoops, executionStepLimit, loopNestingLimit, makeLoopPending, pauseOccurrence, validLoopLabel } from './portable-loop-shape.mjs'
import { admitRestRead, bindHelperParameters, helperCallShape, helperDefaultPrefix, helperOffset, helperRestLimit, isHelperDefaultOperator, isRestRead, readRest } from './portable-helper-location.mjs'
import { lowerEagerTerm } from './portable-eager-lowering.mjs'
import { isEagerOperator, applyEagerOperator, skipLazyRight } from './portable-operators.mjs'
import { completion, handlerAccepts, afterCleanup } from './portable-completion.mjs'
import { observeScalar, finishFunction } from './portable-function-port.mjs'
import { admitAggregate, admitSettledAwait, isSettledAwait, settledChainLimit } from './portable-promise-reaction.mjs'

export const pauseFormat = 'portable-await-fixture/4'
export const pauseFunctionFormat = 'portable-await-function/1'
const need = (ok) => { if (!ok) throw Error('Outside the portable await profile') }
const numeric = (v) => Number.isSafeInteger(v) && Math.abs(v) <= 1_000_000 && !Object.is(v, -0)
const validLabel = (v) => typeof v === 'string' && /^[a-z][a-z0-9-]{0,15}$/.test(v)
const unary = new Set(['push', 'await'])
const isBinary = (op, functionPort) => functionPort ? isEagerOperator(op) : op === '+' || op === '-'
export const isBoundedArrayLengthString = (value) => typeof value === 'string' &&
  (value === '' || /^(?:0|[1-9][0-9]{0,9})(?![\s\S])/.test(value))
export const isOwnHeapField = (name) => typeof name === 'string' &&
  /^[a-z][a-z0-9]{0,15}$/.test(name) && !['constructor','prototype'].includes(name)
const shortCircuit = new Set(['&&', '||', '??'])

export function lowerPause(source, { functionPort = false, sync = false, settledAwait = false } = {}) {
  need((!sync || functionPort) && (!settledAwait || functionPort && !sync))
  need(typeof source === 'string' && source.length <= 1024)
  const file = ts.createSourceFile('pause-fixture.mjs', source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS)
  need(!file.parseDiagnostics.length && file.statements.length === 1)
  const [fn] = file.statements
  need(ts.isFunctionDeclaration(fn) && fn.name?.text === 'run' && !fn.asteriskToken &&
    !fn.type && !fn.typeParameters && fn.parameters.length === (functionPort ? 1 : 0) &&
    fn.modifiers?.map((m) => m.kind).join() === (sync ? [ts.SyntaxKind.ExportKeyword] : [ts.SyntaxKind.ExportKeyword, ts.SyntaxKind.AsyncKeyword]).join() &&
    (fn.body?.statements.length > 0 && fn.body.statements.length <= 3))
  const all = fn.body.statements
  let cellName
  let initial = null
  if (functionPort) {
    const [param] = fn.parameters
    need(all.length <= (sync ? 1 : 2) && ts.isIdentifier(param.name) && /^cell[0-9]?$/.test(param.name.text) &&
      !param.type && !param.initializer && !param.dotDotDotToken && !param.questionToken && !param.modifiers?.length)
    cellName = param.name.text
  }
  if (!functionPort && all.length >= 2) {
    const decl = all[0]
    need(ts.isVariableStatement(decl) && !decl.modifiers?.length &&
      (decl.declarationList.flags & ts.NodeFlags.BlockScoped) === ts.NodeFlags.Let &&
      decl.declarationList.declarations.length === 1)
    const [binding] = decl.declarationList.declarations
    need(ts.isIdentifier(binding.name) && /^cell[0-9]?$/.test(binding.name.text) &&
      !binding.type && !binding.exclamationToken && binding.initializer &&
      ts.isNumericLiteral(binding.initializer) && /^(0|[1-9][0-9]{0,5})$/.test(binding.initializer.getText()))
    cellName = binding.name.text
    initial = Number(binding.initializer.text)
    need(numeric(initial))
  }
  let helperBody
  const helperParameters = []
  const helperDefaults = []
  let helperRestName
  const defaultLiteral = (node) => node.kind === ts.SyntaxKind.NullKeyword ? null :
    node.kind === ts.SyntaxKind.TrueKeyword ? true :
    node.kind === ts.SyntaxKind.FalseKeyword ? false :
    ts.isNumericLiteral(node) && /^(0|[1-9][0-9]{0,5})$/.test(node.getText()) ? Number(node.text) : undefined

  function lowerDefaultExpression(node, depth = 0) {
    need(depth <= 8)
    if (ts.isParenthesizedExpression(node)) return lowerDefaultExpression(node.expression, depth + 1)
    const literal = defaultLiteral(node)
    if (literal !== undefined) return ['value', literal]
    if (ts.isIdentifier(node)) {
      const slot = helperParameters.indexOf(node.text)
      if (slot >= 0) return ['parameter', slot]
      need(node.text === cellName)
      return ['capture']
    }
    const lower = (operand) => lowerDefaultExpression(operand, depth + 1)
    if (ts.isConditionalExpression(node))
      return ['choose', lower(node.condition), lower(node.whenTrue), lower(node.whenFalse)]
    const eager = lowerEagerTerm(node, lower, isHelperDefaultOperator)
    need(eager)
    return ['eager', eager.operator, eager.left, eager.right]
  }
  let loweringHelper = false
  let overlapNames = []
  let closureNames = []
  let iterationClosures = false
  let customIterator = false
  let customForBinding = false
  let heapNames = []
  let heapField
  let lexicalActive = false
  let restDeclared = false
  let restReady = false
  let heapMethod
  let heapExtracted
  let heapLink
  let heapForwarded = false
  let heapArrayLength = 0
  if (all.length === (functionPort ? 2 : 3)) {
    const decl = all[functionPort ? 0 : 1]
    need(ts.isVariableStatement(decl) && !decl.modifiers?.length &&
      (decl.declarationList.flags & ts.NodeFlags.BlockScoped) === ts.NodeFlags.Const &&
      decl.declarationList.declarations.length === 1)
    const [binding] = decl.declarationList.declarations
    const arrow = binding.initializer
    need(ts.isIdentifier(binding.name) && binding.name.text === 'helper' && !binding.type &&
      !binding.exclamationToken && arrow && ts.isArrowFunction(arrow) && !arrow.type &&
      !arrow.typeParameters && arrow.parameters.length <= (functionPort ? 3 : 0) && arrow.modifiers?.length === 1 &&
      arrow.modifiers[0].kind === ts.SyntaxKind.AsyncKeyword && ts.isBlock(arrow.body))
    // All parameter names shadow the capture during initialization, even
    // when their respective slots have not yet been initialized.
    for (const [index, param] of arrow.parameters.entries()) {
      need(ts.isIdentifier(param.name) && (param.name.text === cellName || /^(?:[a-z]|arg[0-9]?)$/.test(param.name.text)) &&
        !param.type && !param.questionToken && !param.modifiers?.length && !helperParameters.includes(param.name.text))
      if (param.dotDotDotToken) {
        need(functionPort && index === arrow.parameters.length - 1 && !arrow.parameters.hasTrailingComma &&
          !param.initializer && param.name.text !== cellName)
        helperRestName = param.name.text
      } else helperParameters.push(param.name.text)
    }
    need(helperParameters.length <= 2)
    if (helperRestName) helperDefaults.push(['helperRest', helperParameters.length])
    for (const [index, param] of arrow.parameters.entries()) {
      if (param.initializer) {
        const init = param.initializer
        let kind = 'value'
        let literal = init
        if (ts.isCallExpression(init)) {
          need(!init.questionDotToken && !init.typeArguments && init.arguments.length === 0 &&
            ts.isParenthesizedExpression(init.expression))
          const arrow = init.expression.expression
          need(ts.isArrowFunction(arrow) && !arrow.modifiers?.length && !arrow.type && !arrow.typeParameters &&
            arrow.parameters.length === 0 && ts.isBlock(arrow.body) && arrow.body.statements.length === 1 &&
            ts.isThrowStatement(arrow.body.statements[0]))
          kind = 'throw'
          literal = arrow.body.statements[0].expression
        }
        let value
        if (kind === 'throw') value = defaultLiteral(literal)
        else {
          const [op, data, ...rest] = lowerDefaultExpression(literal)
          if (op === 'capture') { kind = op; value = null }
          else if (op === 'parameter' || op === 'value') { kind = op; value = data }
          else { kind = 'expression'; value = [op, data, ...rest] }
        }
        need(value !== undefined)
        helperDefaults.push(['defaultHelperParam', index, kind, value])
      }
    }
    helperBody = arrow.body.statements
  }
  function appendFragment(instructions, fragment) {
    const offset = instructions.length
    for (const row of fragment) {
      const [op, target] = row
      if (op === 'optionalComputedStart' || op === 'optionalCallStart') { instructions.push([op,target,offset+row[2]]); continue }
      instructions.push(shortCircuit.has(op) || op === 'ifFalse' || op === 'jump'
        ? [op, offset + target] : row)
    }
    need(instructions.length < 42)
  }
  const isRestName = (node) => loweringHelper && helperRestName && ts.isIdentifier(node) && node.text === helperRestName
  function restIndexLiteral(node) {
    need(ts.isNumericLiteral(node) && /^[0-9]$/.test(node.getText()) && Number(node.text) < helperRestLimit)
    return Number(node.text)
  }
  function restIndex(node) {
    if (!ts.isElementAccessExpression(node) || !isRestName(node.expression)) return undefined
    need(!node.questionDotToken)
    return restIndexLiteral(node.argumentExpression)
  }

  function flattenHelperArguments(args, limit) {
    need(args.length <= 8)
    const result = []
    for (const argument of args) {
      if (ts.isSpreadElement(argument)) {
        need(functionPort)
        let literal = argument.expression
        for (let depth = 0; ts.isParenthesizedExpression(literal); depth++) {
          need(depth < 8)
          literal = literal.expression
        }
        need(ts.isArrayLiteralExpression(literal) && result.length + literal.elements.length <= limit)
        for (const element of literal.elements) {
          need(!ts.isOmittedExpression(element) && !ts.isSpreadElement(element))
          result.push(element)
        }
      } else {
        need(result.length < limit)
        result.push(argument)
      }
    }
    return result
  }

  const settledIntrinsic = (node, names) => ts.isCallExpression(node) && !node.questionDotToken && !node.typeArguments &&
    ts.isPropertyAccessExpression(node.expression) && !node.expression.questionDotToken &&
    ts.isIdentifier(node.expression.expression) && node.expression.expression.text === 'Promise' &&
    names.includes(node.expression.name.text) && node.arguments.length === 1

  function fixtureRequestLabels(call) {
    const [array] = call.arguments
    if (!ts.isArrayLiteralExpression(array) || !array.elements.some((n) =>
        ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'pause')) return null
    need(array.elements.length >= 1 && array.elements.length <= 4)
    return array.elements.map((n) => {
      need(ts.isCallExpression(n) && !n.questionDotToken && !n.typeArguments && ts.isIdentifier(n.expression) &&
        n.expression.text === 'pause' && n.arguments.length === 1 && ts.isStringLiteral(n.arguments[0]) &&
        validLabel(n.arguments[0].text))
      return n.arguments[0].text
    })
  }

  function emitAggregate(instructions, call, depth, index = null, field = null) {
    const [array] = call.arguments
    need(ts.isArrayLiteralExpression(array) && array.elements.length === 2)
    const kinds = []
    for (const input of array.elements) {
      need(settledIntrinsic(input, ['resolve','reject']))
      const start = instructions.length
      emit(instructions, input.arguments[0], depth + 1)
      need(!instructions.slice(start).some(([op]) => op === 'await' || op === 'awaitBoolean' || op === 'awaitScalar' || op === 'awaitValue' || op === 'awaitExactValue' || op === 'awaitBigIntValue' || op === 'callHelper' ||
        op === 'awaitAllIndex' || op === 'awaitAllSettledField' || op === 'awaitRace' || op === 'awaitAny' || isSettledAwait(op)))
      kinds.push(input.expression.name.text)
    }
    instructions.push(index === null ? [call.expression.name.text === 'any' ? 'awaitAny' : 'awaitRace', kinds] : field === null ? ['awaitAllIndex', kinds, index] : ['awaitAllSettledField', kinds, index, field])
  }

  const heapBinding = (n) => ts.isIdentifier(n) ? heapNames.indexOf(n.text) : -1
  function heapReference(n) {
    const binding = heapBinding(n)
    if (binding >= 0) return binding
    if (!heapLink || !ts.isPropertyAccessExpression(n) || n.name.text !== heapLink) return null
    const owner = heapReference(n.expression)
    if (owner === null) return null
    need(!n.questionDotToken)
    const [base, depth] = Array.isArray(owner) ? owner : [owner,0]
    need(depth < 2 && (heapForwarded || base > 0 && depth === 0))
    return [base,depth+1]
  }
  function heapMember(n) {
    if (!ts.isPropertyAccessExpression(n) || n.name.text !== heapField) return null
    const binding = heapReference(n.expression)
    if (binding !== null) need(!n.questionDotToken)
    return binding
  }

  function heapArrayIndex(node) {
    need(ts.isNumericLiteral(node) && /^[0-2]$/.test(node.getText()))
    return Number(node.text)
  }
  function arrayRestIndex(node) {
    need(ts.isNumericLiteral(node) && /^[0-2]$/.test(node.getText()))
    return Number(node.text)
  }
  function arrayRestMember(n) {
    if (!heapArrayLength || !restReady || !ts.isElementAccessExpression(n) || !named(n.expression,'r')) return null
    need(!n.questionDotToken)
    return arrayRestIndex(n.argumentExpression)
  }

  function heapArrayElement(n) {
    if (!heapArrayLength || !ts.isElementAccessExpression(n)) return null
    const binding = heapBinding(n.expression)
    if (binding < 0) return null
    need(!n.questionDotToken)
    return [binding,heapArrayIndex(n.argumentExpression)]
  }

  let computingHeapKey = false
  function computedHeap(n) {
    if (!ts.isElementAccessExpression(n)) return null
    const ref = heapReference(n.expression)
    if (ref === null) return null
    need(!n.questionDotToken)
    return ref
  }

  function emitComputedTarget(instructions, ref, key, depth) {
    need(!computingHeapKey)
    computingHeapKey = true
    const literal = (node) => {
      need(ts.isStringLiteral(node) && isOwnHeapField(node.text))
      return node.text
    }
    instructions.push(['heapComputedTarget',ref])
    while (ts.isParenthesizedExpression(key)) key=key.expression
    if (ts.isConditionalExpression(key)) {
      emit(instructions,key.condition,depth+1)
      instructions.push(['heapComputedSelect',[literal(key.whenTrue),literal(key.whenFalse)]])
    } else instructions.push(['heapComputedKey',literal(key)])
  }

  let optionalComputing = false
  function optionalReceiver(expression) {
    const ref = heapReference(expression)
    return ref !== null ? ['heap',ref] : expression.kind === ts.SyntaxKind.NullKeyword ? ['null',null] :
      ts.isIdentifier(expression) && expression.text === cellName && !loweringHelper ? ['cell',null] : null
  }

  function nestedOptional(node) {
    if (!settledAwait || !ts.isPropertyAccessExpression(node) || node.questionDotToken) return null
    const grouped=ts.isParenthesizedExpression(node.expression)
    const first=grouped ? node.expression.expression : node.expression
    if (!ts.isPropertyAccessExpression(first) || !first.questionDotToken) return null
    const receiver=optionalReceiver(first.expression)
    need(receiver && !heapArrayLength && isOwnHeapField(first.name.text) && isOwnHeapField(node.name.text))
    return [receiver,first.name.text,node.name.text,grouped]
  }

  const named = (node,name) => node && ts.isIdentifier(node) && node.text === name
  const closureParameter = (arrow,name) => arrow.parameters.length === 1 && named(arrow.parameters[0].name,name) &&
    !arrow.parameters[0].initializer && !arrow.parameters[0].type && !arrow.parameters[0].dotDotDotToken &&
    !arrow.parameters[0].questionToken && !arrow.parameters[0].modifiers?.length && !arrow.type && !arrow.typeParameters

  function closureBodyLabel(inner,capture) {
    need(ts.isArrowFunction(inner) && inner.modifiers?.length === 1 && inner.modifiers[0].kind === ts.SyntaxKind.AsyncKeyword &&
      closureParameter(inner,'v') && ts.isBlock(inner.body) && inner.body.statements.length === 2)
    const [write,ret]=inner.body.statements
    need(ts.isExpressionStatement(write) && ts.isBinaryExpression(write.expression) &&
      named(write.expression.left,capture) && write.expression.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isReturnStatement(ret) && named(ret.expression,capture))
    const add=write.expression.right
    need(ts.isBinaryExpression(add) && add.operatorToken.kind === ts.SyntaxKind.PlusToken &&
      ts.isBinaryExpression(add.left) && add.left.operatorToken.kind === ts.SyntaxKind.PlusToken &&
      named(add.left.left,capture) && named(add.left.right,'v') && ts.isAwaitExpression(add.right))
    const wait=add.right.expression
    need(ts.isCallExpression(wait) && named(wait.expression,'pause') && !wait.questionDotToken && !wait.typeArguments &&
      wait.arguments.length === 1 && ts.isStringLiteral(wait.arguments[0]) && validLabel(wait.arguments[0].text))
    return wait.arguments[0].text
  }

  function closureBinding(node) {
    if (ts.isIdentifier(node)) return closureNames.indexOf(node.text)
    if (!iterationClosures || !ts.isElementAccessExpression(node) || !named(node.expression,'f')) return -1
    need(!node.questionDotToken && ts.isNumericLiteral(node.argumentExpression) && /^[01]$/.test(node.argumentExpression.getText()))
    return Number(node.argumentExpression.text)
  }

  function emit(instructions, n, depth) {
    need(n && depth <= 16 && instructions.length < 40)
    if (ts.isParenthesizedExpression(n)) return emit(instructions, n.expression, depth + 1)
    if (ts.isNumericLiteral(n)) {
      need(/^(0|[1-9][0-9]{0,5})$/.test(n.getText()) && numeric(Number(n.text)))
      instructions.push(['push', Number(n.text)])
    } else if (n.kind === ts.SyntaxKind.TrueKeyword || n.kind === ts.SyntaxKind.FalseKeyword) {
      instructions.push(['push', n.kind === ts.SyntaxKind.TrueKeyword])
    } else if (ts.isDeleteExpression(n)) {
      const slot = heapArrayElement(n.expression)
      if (slot) {instructions.push(['heapArrayDelete',slot]); return}
      let ref = heapMember(n.expression)
      if (ref === null && ts.isElementAccessExpression(n.expression)) {
        ref = computedHeap(n.expression)
        need(ref !== null && ts.isStringLiteral(n.expression.argumentExpression) &&
          n.expression.argumentExpression.text === heapField)
      }
      need(ref !== null)
      instructions.push(['heapDelete',ref])
    } else if (arrayRestMember(n) !== null) {
      instructions.push(['arrayRestRead',arrayRestMember(n)])
    } else if (heapArrayLength && restReady && ts.isPropertyAccessExpression(n) && named(n.expression,'r')) {
      need(!n.questionDotToken && n.name.text === 'length')
      instructions.push(['arrayRestLength'])
    } else if (restReady && ts.isPropertyAccessExpression(n) && named(n.expression,'r')) {
      need(!n.questionDotToken && n.name.text === heapField)
      instructions.push(['heapRestRead',heapField])
    } else if (nestedOptional(n)) {
      instructions.push(['optionalNested',nestedOptional(n)])
    } else if (settledAwait && ts.isElementAccessExpression(n) && n.questionDotToken) {
      need(!optionalComputing && !heapArrayLength && !loweringHelper)
      let key = n.argumentExpression
      while (ts.isParenthesizedExpression(key)) key=key.expression
      const receiver = optionalReceiver(n.expression)
      need(receiver && ts.isConditionalExpression(key) && [key.whenTrue,key.whenFalse].every((arm) =>
        ts.isStringLiteral(arm) && isOwnHeapField(arm.text) && arm.text !== heapLink))
      const open = ['optionalComputedStart',receiver,-1]
      instructions.push(open)
      optionalComputing=true
      emit(instructions,key.condition,depth+1)
      optionalComputing=false
      instructions.push(['optionalComputedSelect',[key.whenTrue.text,key.whenFalse.text]])
      open[2]=instructions.length
    } else if (settledAwait && ts.isPropertyAccessExpression(n) && n.questionDotToken) {
      const name = n.name.text
      need(isOwnHeapField(name) && name !== heapLink && !heapArrayLength)
      const receiver = optionalReceiver(n.expression)
      need(receiver)
      instructions.push(['optionalOwn',[...receiver,name]])
    } else if (heapArrayElement(n)) {
      instructions.push(['heapArrayRead',heapArrayElement(n)])
    } else if (heapArrayLength && ts.isPropertyAccessExpression(n) && heapBinding(n.expression) >= 0) {
      need(!n.questionDotToken && n.name.text === 'length')
      instructions.push(['heapArrayLength',heapBinding(n.expression)])
    } else if (computedHeap(n) !== null) {
      emitComputedTarget(instructions,computedHeap(n),n.argumentExpression,depth)
      instructions.push(['heapComputedRead'])
      computingHeapKey = false
    } else if (heapMember(n) !== null) {
      instructions.push(['heapRead',heapMember(n)])
    } else if (settledAwait && ts.isPropertyAccessExpression(n) && ts.isElementAccessExpression(n.expression) &&
        ts.isParenthesizedExpression(n.expression.expression) && ts.isAwaitExpression(n.expression.expression.expression)) {
      const item = n.expression
      const call = item.expression.expression.expression
      need(!n.questionDotToken && !item.questionDotToken && ts.isNumericLiteral(item.argumentExpression) &&
        /^[0-3]$/.test(item.argumentExpression.getText()) && settledIntrinsic(call, ['allSettled']) &&
        ['status','value','reason'].includes(n.name.text))
      const index = Number(item.argumentExpression.text)
      const labels = fixtureRequestLabels(call)
      if (labels) {
        need(n.name.text === 'status')
        instructions.push(['awaitAllSettledRequests',labels,index])
      } else emitAggregate(instructions, call, depth, index, n.name.text)
    } else if (settledAwait && ts.isElementAccessExpression(n) &&
        ts.isParenthesizedExpression(n.expression) && ts.isAwaitExpression(n.expression.expression)) {
      const call = n.expression.expression.expression
      need(!n.questionDotToken && ts.isNumericLiteral(n.argumentExpression) && /^[0-3]$/.test(n.argumentExpression.getText()) &&
        settledIntrinsic(call, ['all']))
      const index = Number(n.argumentExpression.text)
      const labels = fixtureRequestLabels(call)
      if (labels) instructions.push(['awaitAllRequests', labels, index])
      else emitAggregate(instructions, call, depth, index)
    } else if (ts.isPropertyAccessExpression(n) && isRestName(n.expression)) {
      need(!n.questionDotToken && n.name.text === 'length')
      instructions.push(['getRestLength'])
    } else if (ts.isElementAccessExpression(n) && isRestName(n.expression)) {
      instructions.push(['getRestIndex', restIndex(n)])
    } else if (functionPort && n.kind === ts.SyntaxKind.NullKeyword) instructions.push(['pushNull'])
    else if (ts.isIdentifier(n)) {
      if (customForBinding && n.text === 'v') {instructions.push(['customForValue']);return}
      const index = loweringHelper ? helperParameters.indexOf(n.text) : -1
      if (index >= 0) instructions.push(['getHelperParam', index])
      else {
        need(cellName && n.text === cellName)
        instructions.push([lexicalActive ? 'lexRead' : 'getCell'])
      }
    } else if (functionPort && ts.isConditionalExpression(n)) {
      emit(instructions, n.condition, depth + 1)
      const alternate = ['ifFalse', -1]
      instructions.push(alternate)
      emit(instructions, n.whenTrue, depth + 1)
      const join = ['jump', -1]
      instructions.push(join)
      alternate[1] = instructions.length
      emit(instructions, n.whenFalse, depth + 1)
      join[1] = instructions.length
    } else if (ts.isBinaryExpression(n)) {
      const op = n.operatorToken.getText()
      const lhsObject = heapReference(n.left), rhsObject = heapReference(n.right)
      if (settledAwait && op === '===') {
        const undefinedName = (node) => ts.isIdentifier(node) && node.text === 'undefined'
        const operand = undefinedName(n.left) ? n.right : undefinedName(n.right) ? n.left : null
        let bare=operand
        while(bare&&ts.isParenthesizedExpression(bare))bare=bare.expression
        const ownedValue=bare&&ts.isAwaitExpression(bare)&&ts.isCallExpression(bare.expression)&&
          ts.isIdentifier(bare.expression.expression)&&['pauseValue','pauseExactValue','pauseBigIntValue'].includes(bare.expression.expression.text)&&
          cellName!=='undefined'&&!helperParameters.includes('undefined')
        if (operand && (ownedValue || ts.isPropertyAccessExpression(operand) && (operand.questionDotToken || nestedOptional(operand)))) {
          emit(instructions,operand,depth+1)
          instructions.push(['optionalIsUndefined'])
          return
        }
      }

      const lhsClosure = closureBinding(n.left)
      const rhsClosure = closureBinding(n.right)
      if (op === 'in' && heapArrayLength && restReady && named(n.right,'r')) {
        instructions.push(['arrayRestHas',arrayRestIndex(n.left)])
        return
      }
      if (op === '===' && heapArrayLength && restReady) {
        const index = named(n.right,'undefined') ? arrayRestMember(n.left) :
          named(n.left,'undefined') ? arrayRestMember(n.right) : null
        if(index !== null){instructions.push(['arrayRestUndefined',index]);return}
      }
      if (op === 'in' && restReady && named(n.right,'r')) {
        need(ts.isStringLiteral(n.left) && isOwnHeapField(n.left.text))
        instructions.push(['heapRestHas',n.left.text])
        return
      }
      if (op === '===' && restReady && heapLink) {
        const restRef=(node)=>ts.isPropertyAccessExpression(node) && !node.questionDotToken &&
          named(node.expression,'r') && node.name.text === heapLink
        if (restRef(n.left) || restRef(n.right)) {
          const ref=restRef(n.left)?rhsObject:lhsObject
          need(ref !== null)
          instructions.push(['heapRestRefSame',ref])
          return
        }
      }
      if (op === '===' && lhsClosure >= 0 && rhsClosure >= 0) {
        instructions.push(['closureSame',[lhsClosure,rhsClosure]])
        return
      }
      if (op === '===' && lhsObject !== null && rhsObject !== null) {
        instructions.push(['heapSame',[lhsObject,rhsObject]])
        return
      }
      if (op === '=' && heapArrayLength && ts.isPropertyAccessExpression(n.left) &&
          heapBinding(n.left.expression) >= 0 && n.left.name.text === 'length') {
        need(!n.left.questionDotToken)
        const binding=heapBinding(n.left.expression)
        const text=n.right.getText()
        if (ts.isNumericLiteral(n.right) && /^[0-3]$/.test(text))
          instructions.push(['heapArrayResize',[binding,Number(text)]])
        else {
          if (ts.isStringLiteral(n.right)) {
            need(isBoundedArrayLengthString(n.right.text))
            instructions.push(['heapArrayLengthString',n.right.text])
          } else if (/^-?(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,6})?$/.test(text)) {
            const value=Number(text)
            need(Number.isFinite(value) && Math.abs(value) <= 4294967296 && !Object.is(value,-0))
            instructions.push(['heapArrayLengthNumber',value])
          } else emit(instructions,n.right,depth+1)
          instructions.push(['heapArrayResizeDynamic',binding])
        }
        return
      }
      if (op === '=' && heapArrayElement(n.left)) {
        emit(instructions,n.right,depth+1)
        instructions.push(['heapArrayWrite',heapArrayElement(n.left)])
        return
      }
      if (op === '=' && computedHeap(n.left) !== null) {
        emitComputedTarget(instructions,computedHeap(n.left),n.left.argumentExpression,depth)
        emit(instructions,n.right,depth+1)
        instructions.push(['heapComputedWrite'])
        computingHeapKey = false
        return
      }
      if (op === '=' && heapMember(n.left) !== null) {
        emit(instructions,n.right,depth+1)
        instructions.push(['heapWrite',heapMember(n.left)])
        return
      }
      if (op === 'in' && heapArrayLength && rhsObject !== null) {
        instructions.push(['heapArrayHas',[rhsObject,heapArrayIndex(n.left)]])
        return
      }
      if (op === 'in' && rhsObject !== null) {
        need(ts.isStringLiteral(n.left) && n.left.text === heapField)
        instructions.push(['heapHas',rhsObject])
        return
      }
      if (op === 'in' && isRestName(n.right)) {
        instructions.push(['checkRestPresent', restIndexLiteral(n.left)])
        return
      }
      if (op === '===' && loweringHelper && helperRestName) {
        const undefinedIdentifier = (x) => ts.isIdentifier(x) && x.text === 'undefined'
        const index = undefinedIdentifier(n.right) ? restIndex(n.left) :
          undefinedIdentifier(n.left) ? restIndex(n.right) : undefined
        if (index !== undefined) { instructions.push(['checkRestMissing', index]); return }
      }
      if (op === '=') {
        need(cellName && ts.isIdentifier(n.left) && n.left.text === cellName &&
          (!loweringHelper || !helperParameters.includes(cellName)))
        emit(instructions, n.right, depth + 1)
        instructions.push([lexicalActive ? 'lexWrite' : 'setCell'])
        return
      }
      const eager = lowerEagerTerm(n, (operand) => {
        const rows = []
        emit(rows, operand, depth + 1)
        return rows
      }, (operator) => isBinary(operator, functionPort))
      if (eager) {
        appendFragment(instructions, eager.left)
        appendFragment(instructions, eager.right)
        instructions.push([eager.operator])
        return
      }
      need(shortCircuit.has(op) && (op !== '??' || functionPort))
      const conflicts = (child) => ts.isBinaryExpression(child) &&
        (op === '??' ? ['&&','||'].includes(child.operatorToken.getText()) : child.operatorToken.getText() === '??')
      need(!conflicts(n.left) && !conflicts(n.right))
      emit(instructions, n.left, depth + 1)
      const branch = [op, -1]
      instructions.push(branch)
      emit(instructions, n.right, depth + 1)
      branch[1] = instructions.length
    } else if (ts.isAwaitExpression(n)) {
      need(!sync)
      const call = n.expression
      if (heapMethod && ts.isCallExpression(call)) {
        const extracted=named(call.expression,heapExtracted)
        const member=ts.isPropertyAccessExpression(call.expression) ? heapBinding(call.expression.expression) : -1
        if (extracted || member >= 0 && call.expression.name.text === heapMethod) {
          need(!call.questionDotToken && !call.typeArguments && (extracted || !call.expression.questionDotToken) &&
            call.arguments.length === 1 && !optionalComputing)
          instructions.push(['heapMethodTarget',extracted ? null : member])
          optionalComputing=true
          emit(instructions,call.arguments[0],depth+1)
          optionalComputing=false
          instructions.push(['heapMethodCall'])
          return
        }
      }
      const binding = ts.isCallExpression(call) ? closureBinding(call.expression) : -1
      if (settledAwait && ts.isCallExpression(call) && call.questionDotToken) {
        const receiver=binding >= 0 ? ['closure',binding] : call.expression.kind === ts.SyntaxKind.NullKeyword ?
          ['null',null] : named(call.expression,cellName) && !loweringHelper ? ['cell',null] : null
        need(receiver && !call.typeArguments && call.arguments.length === 1 && !optionalComputing)
        const open=['optionalCallStart',receiver,-1]
        instructions.push(open)
        optionalComputing=true
        emit(instructions,call.arguments[0],depth+1)
        optionalComputing=false
        instructions.push(['optionalCallInvoke'])
        open[2]=instructions.length
        return
      }
      if (binding >= 0) {
        need(!call.questionDotToken && !call.typeArguments && call.arguments.length === 1)
        emit(instructions,call.arguments[0],depth+1)
        instructions.push(['closureCall',binding])
        return
      }
      const group = ts.isIdentifier(call) ? overlapNames.indexOf(call.text) : -1
      if (group >= 0) { instructions.push(['awaitOverlap',group]); return }
      if (helperBody && ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments &&
          ts.isIdentifier(call.expression) && call.expression.text === 'helper') {
        const arity = helperParameters.length
        need(!loweringHelper)
        const flattened = flattenHelperArguments(call.arguments, arity + (helperRestName ? helperRestLimit : 0))
        let supplied = 0
        for (let i = 0; i < arity; i++) {
          const argument = flattened[i]
          if (!argument || ts.isIdentifier(argument) && argument.text === 'undefined') {
            need(helperDefaults.some(([, index]) => index === i))
          } else {
            emit(instructions, argument, depth + 1)
            supplied |= 1 << i
          }
        }
        const full = (1 << arity) - 1
        if (helperRestName) {
          const rest = flattened.slice(arity)
          let undefinedMask = 0
          for (const [index, argument] of rest.entries()) {
            if (ts.isIdentifier(argument) && argument.text === 'undefined') undefinedMask |= 1 << index
            else emit(instructions, argument, depth + 1)
          }
          instructions.push(['callHelper', arity, supplied, rest.length, ...(undefinedMask ? [undefinedMask] : [])])
        } else instructions.push(arity === 0 ? ['callHelper'] :
          supplied === full ? ['callHelper', arity] : ['callHelper', arity, supplied])
        return
      }
      if (settledAwait && settledIntrinsic(call, ['race','any'])) {
        const labels = fixtureRequestLabels(call)
        if (labels) {
          instructions.push([call.expression.name.text === 'any' ? 'awaitAnyRequests' : 'awaitRaceRequests', labels])
          return
        }
        emitAggregate(instructions, call, depth)
        return
      }
      if (settledAwait && ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments) {
        const member = (expr) => ts.isPropertyAccessExpression(expr) && !expr.questionDotToken ? expr : null
        const stages = []
        let base = call
        while (ts.isCallExpression(base) && !base.questionDotToken && !base.typeArguments) {
          const method = member(base.expression)
          if (!method || !['then', 'catch', 'finally'].includes(method.name.text)) break
          need(stages.length < settledChainLimit)
          stages.unshift([method.name.text, base.arguments])
          base = method.expression
        }
        const intrinsic = ts.isCallExpression(base) && !base.questionDotToken && !base.typeArguments ? member(base.expression) : null
        if (intrinsic && ts.isIdentifier(intrinsic.expression) && intrinsic.expression.text === 'Promise' &&
            (intrinsic.name.text === 'resolve' || intrinsic.name.text === 'reject')) {
          need(base.arguments.length === 1)
          function lowerCallback(arrow) {
            need(ts.isArrowFunction(arrow) && !arrow.modifiers?.length && !arrow.type && !arrow.typeParameters &&
              arrow.parameters.length === 1)
            const [param] = arrow.parameters
            need(ts.isIdentifier(param.name) && /^(?:[a-z]|arg[0-9]?)$/.test(param.name.text) &&
              !param.type && !param.initializer && !param.dotDotDotToken && !param.questionToken && !param.modifiers?.length)
            if (ts.isBlock(arrow.body)) {
              need(arrow.body.statements.length === 1 && ts.isThrowStatement(arrow.body.statements[0]))
              const { expression } = arrow.body.statements[0]
              if (ts.isIdentifier(expression) && expression.text === param.name.text)
                return { op: 'throw-input', literal: null }
              const literal = defaultLiteral(expression)
              need(literal !== undefined)
              return { op: 'throw', literal }
            }
            let body = arrow.body
            let adoption
            if (ts.isCallExpression(body) && !body.questionDotToken && !body.typeArguments &&
                body.arguments.length === 1 && ['resolve', 'reject'].includes(member(body.expression)?.name.text) &&
                ts.isIdentifier(body.expression.expression) && body.expression.expression.text === 'Promise') {
              adoption = body.expression.name.text
              body = body.arguments[0]
            }
            const constant = adoption ? undefined : defaultLiteral(body)
            if (constant !== undefined) return { op: 'value', literal: constant }
            need(ts.isBinaryExpression(body))
            const { left, operatorToken, right } = body
            need(ts.isIdentifier(left) && left.text === param.name.text && operatorToken.kind === ts.SyntaxKind.PlusToken &&
              ts.isNumericLiteral(right))
            const literal = defaultLiteral(right)
            need(literal !== undefined)
            return { op: adoption === 'resolve' ? 'adopt-add' : adoption === 'reject' ? 'adopt-reject-add' : '+', literal }
          }
          const recipes = stages.map(([method, args]) => {
            if (method === 'finally') {
              const [arrow] = args
              need(args.length === 1 && ts.isArrowFunction(arrow) && !arrow.modifiers?.length &&
                !arrow.type && !arrow.typeParameters && arrow.parameters.length === 0)
              const body = arrow.body
              const abrupt = ts.isBlock(body)
              if (abrupt) need(body.statements.length === 1 && ts.isThrowStatement(body.statements[0]))
              const literal = defaultLiteral(abrupt ? body.statements[0].expression : body)
              need(literal !== undefined)
              const recipe = {op: abrupt ? 'finally-throw' : 'finally-value', literal}
              return [recipe, recipe]
            }
            if (method === 'catch') {
              need(args.length === 1)
              return [null, lowerCallback(args[0])]
            }
            need(args.length === 1 || args.length === 2)
            const [first, second] = args
            const absent = second && (first.kind === ts.SyntaxKind.NullKeyword ||
              ts.isIdentifier(first) && first.text === 'undefined')
            const callbacks = [absent ? null : lowerCallback(first)]
            if (second) callbacks.push(lowerCallback(second))
            return callbacks
          })
          emit(instructions, base.arguments[0], depth + 1)
          instructions.push(recipes.length >= 2 ? ['awaitSettledChain', intrinsic.name.text, recipes] :
            recipes.length === 1 ? ['awaitThenSettled', intrinsic.name.text, ...recipes[0]] : ['awaitSettled', intrinsic.name.text])
          return
        }
      }
      if (settledAwait && ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments &&
          ts.isIdentifier(call.expression) && ['pauseBoolean','pauseScalar','pauseValue','pauseExactValue','pauseBigIntValue'].includes(call.expression.text)) {
        need(call.arguments.length === 1 && ts.isStringLiteral(call.arguments[0]) && validLabel(call.arguments[0].text))
        const kinds={pauseBoolean:'awaitBoolean',pauseScalar:'awaitScalar',pauseValue:'awaitValue',pauseExactValue:'awaitExactValue',pauseBigIntValue:'awaitBigIntValue'}
        if(['pauseValue','pauseExactValue','pauseBigIntValue'].includes(call.expression.text))
          need(cellName!==call.expression.text&&!helperParameters.includes(call.expression.text))
        instructions.push([kinds[call.expression.text],call.arguments[0].text])
        return
      }
      need(ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments &&
        ts.isIdentifier(call.expression) && call.expression.text === 'pause' && call.arguments.length === 1 &&
        ts.isStringLiteral(call.arguments[0]) && validLabel(call.arguments[0].text))
      instructions.push(['await', call.arguments[0].text])
    } else need(false)
  }
  function statements(items, isCleanup, prefix = []) {
    need(items.length > 0 && items.length <= 8)
    const code = [...prefix]
    function statementEffect(stmt) {
      need(ts.isExpressionStatement(stmt))
      const call = stmt.expression
      const pattern = ts.isParenthesizedExpression(call) ? call.expression : null
      if (customIterator && pattern && ts.isBinaryExpression(pattern) &&
          pattern.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isArrayLiteralExpression(pattern.left) &&
          named(pattern.right,'iter')) {
        need(pattern.left.elements.length >= 1 && pattern.left.elements.length <= 2)
        for(const entry of pattern.left.elements){
          need(ts.isBinaryExpression(entry) && entry.operatorToken.kind === ts.SyntaxKind.EqualsToken && named(entry.left,cellName))
          code.push(['customIteratorNext'])
          const branch=['defaultUndefined',-1]
          code.push(branch);emit(code,entry.right,0);branch[1]=code.length
          code.push(['setCell'],['drop'])
        }
        code.push(['customIteratorClose'])
        return
      }
      if (heapArrayLength && pattern && ts.isBinaryExpression(pattern) &&
          pattern.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isArrayLiteralExpression(pattern.left)) {
        const binding=heapBinding(pattern.right)
        const elements=Array.from(pattern.left.elements)
        const rest=elements.length && ts.isSpreadElement(elements.at(-1)) ? elements.pop() : null
        need(binding >= 0 && elements.length <= 3 && (rest ? restDeclared && !restReady && named(rest.expression,'r') : elements.length >= 1))
        code.push(['arrayIteratorStart',binding])
        for(const entry of elements){
          if(ts.isOmittedExpression(entry)){code.push(['arrayIteratorAdvance','elide']);continue}
          need(ts.isBinaryExpression(entry) && entry.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
            named(entry.left,cellName) && !lexicalActive)
          code.push(['arrayIteratorAdvance','take'])
          const branch=['defaultUndefined',-1]
          code.push(branch)
          emit(code,entry.right,0)
          branch[1]=code.length
          code.push(['setCell'],['drop'])
        }
        if(rest){code.push(['arrayIteratorRest']);restReady=true}
        else code.push(['arrayIteratorEnd'])
        return
      }
      if (heapField && pattern && ts.isBinaryExpression(pattern) &&
          pattern.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isObjectLiteralExpression(pattern.left)) {
        const binding=heapBinding(pattern.right)
        const fields=new Set()
        const properties=Array.from(pattern.left.properties)
        const rest=properties.length>0 && ts.isSpreadAssignment(properties.at(-1)) ? properties.pop() : null
        need(binding >= 0 && (rest ? restDeclared && !restReady && !heapMethod && named(rest.expression,'r') &&
          properties.length >= 1 && properties.length <= 2 : properties.length === 2))
        for (const property of properties) {
          need(ts.isPropertyAssignment(property) && ts.isIdentifier(property.name) &&
            isOwnHeapField(property.name.text) && property.name.text !== heapLink && property.name.text !== heapMethod &&
            !fields.has(property.name.text))
          fields.add(property.name.text)
          const entry=property.initializer
          need(ts.isBinaryExpression(entry) && entry.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
            named(entry.left,cellName) && !lexicalActive)
          code.push(['heapDestructureRead',[binding,property.name.text]])
          const branch=['defaultUndefined',-1]
          code.push(branch)
          emit(code,entry.right,0)
          branch[1]=code.length
          code.push(['setCell'],['drop'])
        }
        if(rest){code.push(['heapRestCopy',[binding,[...fields]]]);restReady=true}
        return
      }
      if (heapLink && ts.isBinaryExpression(call) && call.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
          ts.isPropertyAccessExpression(call.left) && call.left.name.text === heapLink && heapBinding(call.left.expression) === 0) {
        need(!heapForwarded && !call.left.questionDotToken && heapBinding(call.right) === 1)
        heapForwarded = true
        code.push(['heapForward'])
        return
      }
      if (functionPort && ts.isCallExpression(call) && ts.isIdentifier(call.expression) && call.expression.text === 'observe') {
        need(!call.questionDotToken && !call.typeArguments && call.arguments.length === 1)
        emit(code, call.arguments[0], 0)
        code.push(['observe'])
      } else {
        emit(code, stmt.expression, 0)
        code.push(['drop'])
      }
    }
    function loop(raw, enclosing) {
      const labeled = ts.isLabeledStatement(raw)
      const stmt = labeled ? raw.statement : raw
      const label = labeled ? raw.label.text : null
      need((!labeled || (validLoopLabel(label) && !enclosing.some((scope) => scope.label === label))) &&
        enclosing.length < loopNestingLimit && ts.isWhileStatement(stmt) && ts.isBlock(stmt.statement) &&
        stmt.statement.statements.length > 0 && stmt.statement.statements.length <= 8)
      const condition = code.length
      emit(code, stmt.expression, 0)
      const exit = labeled ? ['loopFalse', -1, label] : ['loopFalse', -1]
      code.push(exit)
      const breaks = []
      const scopes = [...enclosing, { label, condition, breaks }]
      for (const item of stmt.statement.statements) {
        if (ts.isWhileStatement(item) || ts.isLabeledStatement(item)) { loop(item, scopes); continue }
        let control = item
        let predicate = null
        if (ts.isIfStatement(item)) {
          need(!item.elseStatement && ts.isBlock(item.thenStatement) && item.thenStatement.statements.length === 1)
          control = item.thenStatement.statements[0]
          predicate = item.expression
        }
        let cleanupItems = null
        if (ts.isTryStatement(control)) {
          need(!control.catchClause && control.finallyBlock && control.tryBlock.statements.length === 1 &&
            control.finallyBlock.statements.length > 0 && control.finallyBlock.statements.length <= 8)
          cleanupItems = control.finallyBlock.statements
          control = control.tryBlock.statements[0]
          need(ts.isBreakStatement(control) || ts.isContinueStatement(control) ||
            functionPort && (ts.isReturnStatement(control) || ts.isThrowStatement(control)))
        }
        if (cleanupItems && (ts.isReturnStatement(control) || ts.isThrowStatement(control))) {
          const expression=control.expression
          need(expression)
          const literal=defaultLiteral(expression)
          const input=ts.isIdentifier(expression) && expression.text === cellName ? 'cell' : literal
          need(input !== undefined)
          const last=cleanupItems.at(-1)
          need((ts.isBreakStatement(last) || ts.isContinueStatement(last)) && !last.label)
          if (predicate) emit(code,predicate,0)
          else code.push(['push',true])
          const guard=['loopIfFalse',-1]
          const protect=['loopProtect',input,ts.isReturnStatement(control) ? 'return' : 'throw',-1]
          code.push(guard,protect)
          for(const stmt of cleanupItems.slice(0,-1)) statementEffect(stmt)
          const breaking=ts.isBreakStatement(last)
          const override=['loopOverride',breaking ? -1 : condition,breaking ? 'break' : 'continue']
          code.push(override)
          if (breaking) breaks.push(override)
          protect[3]=code.length-1
          guard[1]=code.length
          continue
        }
        if (ts.isBreakStatement(control) || ts.isContinueStatement(control)) {
          const name = control.label?.text
          const destination = name === undefined ? scopes.at(-1) : scopes.findLast((scope) => scope.label === name)
          need(destination)
          if (predicate) emit(code, predicate, 0)
          else code.push(['push', true])
          const guard = ['loopIfFalse', -1]
          code.push(guard)
          const breaking = ts.isBreakStatement(control)
          if (cleanupItems) {
            const save = ['loopProtect', breaking ? -1 : destination.condition, breaking ? 'break' : 'continue', -1]
            if (name !== undefined) save.push(name)
            code.push(save)
            if (breaking) destination.breaks.push(save)
            for (const [index, cleanupItem] of cleanupItems.entries()) {
              if (ts.isReturnStatement(cleanupItem) || ts.isThrowStatement(cleanupItem)) {
                need(index === cleanupItems.length - 1)
                emit(code, cleanupItem.expression, 0)
                code.push([ts.isReturnStatement(cleanupItem) ? 'loopReturn' : 'loopThrow'])
              } else statementEffect(cleanupItem)
            }
            if (!['loopReturn', 'loopThrow'].includes(code.at(-1)[0])) code.push(['loopResume'])
            save[3] = code.length - 1
          } else {
            const jump = [breaking ? 'loopBreak' : 'loopContinue', breaking ? -1 : destination.condition]
            if (name !== undefined) jump.push(name)
            if (breaking) destination.breaks.push(jump)
            code.push(jump)
          }
          guard[1] = code.length
        } else {
          need(predicate === null)
          statementEffect(item)
        }
      }
      code.push(['loopBack', condition])
      exit[1] = code.length
      for (const jump of breaks) jump[1] = exit[1]
    }
    for (const [i, stmt] of items.entries()) {
      if (settledAwait && !isCleanup && i === 0 && ts.isVariableStatement(stmt) &&
          stmt.getText().replace(/\s/g,'') === 'leti=0;') {
        customIterator=true
      } else if (settledAwait && customIterator && i === 1 && ts.isVariableStatement(stmt)) {
        const [decl]=stmt.declarationList.declarations
        need(!stmt.modifiers?.length && stmt.declarationList.declarations.length === 1 &&
          (stmt.declarationList.flags & ts.NodeFlags.BlockScoped) === ts.NodeFlags.Const && named(decl.name,'iter') &&
          !decl.type && !decl.exclamationToken && decl.initializer && ts.isObjectLiteralExpression(decl.initializer) &&
          decl.initializer.properties.length === 3)
        const methods=decl.initializer.properties
        need(methods.every((method)=>ts.isMethodDeclaration(method) && !method.modifiers?.length &&
          !method.asteriskToken && !method.type && !method.typeParameters && method.parameters.length === 0 &&
          method.getText().indexOf('"') === -1 && method.getText().indexOf("'") === -1))
        const [iteratorMethod,nextMethod,returnMethod]=methods
        need(iteratorMethod.body?.statements.length === 1 && ts.isReturnStatement(iteratorMethod.body.statements[0]) &&
          nextMethod.body?.statements.length === 1 && ts.isReturnStatement(nextMethod.body.statements[0]) &&
          returnMethod.body?.statements.length === 2 && ts.isExpressionStatement(returnMethod.body.statements[0]) &&
          (ts.isReturnStatement(returnMethod.body.statements[1]) || ts.isThrowStatement(returnMethod.body.statements[1])))
        const [iter,next,close]=methods.map(method=>method.getText().replace(/\s/g,''))
        need(iter==='[Symbol.iterator](){returnthis;}')
        const data=/^next\(\)\{returni\+\+<([0-2])\?\{done:false,value:(undefined|(?:0|[1-9][0-9]{0,2}))\}:\{done:true\};\}$/.exec(next)
        const finish=/^return\(\)\{observe\(((?:0|[1-9][0-9]{0,2}))\);(?:return\{\}|throw((?:0|[1-9][0-9]{0,2})));\}$/.exec(close)
        need(data && finish)
        code.push(['customIteratorInit',[Number(data[1]),data[2]==='undefined'?null:Number(data[2]),
          Number(finish[1]),finish[2]===undefined?null:Number(finish[2])]])
      } else       if ((heapField || heapArrayLength) && !isCleanup && ts.isVariableStatement(stmt)) {
        const list=stmt.declarationList
        const [decl]=list.declarations
        need(!restDeclared && !stmt.modifiers?.length && (list.flags & ts.NodeFlags.BlockScoped) === ts.NodeFlags.Let &&
          list.declarations.length === 1 && named(decl.name,'r') && !decl.initializer && !decl.type && !decl.exclamationToken)
        restDeclared=true
      } else       if (settledAwait && !isCleanup && !loweringHelper && ts.isBlock(stmt)) {
        need(!lexicalActive && stmt.statements.length >= 2 && stmt.statements.length <= 5)
        const declarations=stmt.statements.filter(ts.isVariableStatement)
        need(declarations.length === 1)
        const [decl]=declarations
        const list=decl.declarationList
        const flag=list.flags & ts.NodeFlags.BlockScoped
        need(!decl.modifiers?.length && (flag === ts.NodeFlags.Let || flag === ts.NodeFlags.Const) && list.declarations.length === 1)
        const [binding]=list.declarations
        need(named(binding.name,cellName) && !binding.type && !binding.exclamationToken && binding.initializer)
        code.push(['lexEnter',flag === ts.NodeFlags.Let ? 'let' : 'const'])
        lexicalActive=true
        for(const inner of stmt.statements){
          if(inner === decl){emit(code,binding.initializer,0);code.push(['lexInit'])}
          else statementEffect(inner)
        }
        lexicalActive=false
        code.push(['lexLeave'])
      } else if (settledAwait && !isCleanup && !loweringHelper && i === 0 && ts.isVariableStatement(stmt)) {
        const list = stmt.declarationList
        need(!stmt.modifiers?.length && (list.flags & ts.NodeFlags.BlockScoped) === ts.NodeFlags.Const)
        if (list.declarations.length === 1) {
          const [decl]=list.declarations
          need(named(decl.name,'f') && !decl.type && !decl.exclamationToken && decl.initializer &&
            ts.isArrayLiteralExpression(decl.initializer) && decl.initializer.elements.length === 0)
          iterationClosures=true
          continue
        }
        need([2,3,4].includes(list.declarations.length))
        if (list.declarations.length === 4) {
          const [factory,one,two,alias] = list.declarations
          for (const decl of list.declarations) need(!decl.type && !decl.exclamationToken)
          need(named(factory.name,'make') && named(one.name,'a') && named(two.name,'b') && named(alias.name,'c') &&
            named(alias.initializer,'a') && factory.initializer && ts.isArrowFunction(factory.initializer))
          const outer=factory.initializer
          need(!outer.modifiers?.length && closureParameter(outer,'x'))
          const label=closureBodyLabel(outer.body,'x')
          for (const decl of [one,two]) {
            const call=decl.initializer
            need(call && ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments &&
              named(call.expression,'make') && call.arguments.length === 1)
            emit(code,call.arguments[0],0)
          }
          need(code.length === 2 && code.every(([op]) => op === 'push' || op === 'getCell'))
          code.push(['closureAllocate',label])
          closureNames=['a','b','c']
          continue
        }
        const [first, second, alias] = list.declarations
        if (alias && first.initializer && ts.isObjectLiteralExpression(first.initializer) &&
            first.initializer.properties.length === 2) {
          need(named(first.name,'a') && named(second.name,'b') && named(alias.name,'c') &&
            named(second.initializer,'a') && alias.initializer && ts.isPropertyAccessExpression(alias.initializer) &&
            !alias.initializer.questionDotToken && named(alias.initializer.expression,'a'))
          for (const decl of [first,second,alias]) need(!decl.type && !decl.exclamationToken)
          const [scalar,method]=first.initializer.properties
          need(ts.isPropertyAssignment(scalar) && ts.isIdentifier(scalar.name) && isOwnHeapField(scalar.name.text) &&
            ts.isPropertyAssignment(method) && ts.isIdentifier(method.name) && isOwnHeapField(method.name.text) &&
            method.name.text !== scalar.name.text && alias.initializer.name.text === method.name.text &&
            ts.isFunctionExpression(method.initializer))
          const fn=method.initializer
          need(!fn.name && !fn.asteriskToken && closureParameter(fn,'v') &&
            fn.modifiers?.length === 1 && fn.modifiers[0].kind === ts.SyntaxKind.AsyncKeyword &&
            fn.body.statements.length === 1 && ts.isReturnStatement(fn.body.statements[0]))
          const term=fn.body.statements[0].expression
          need(term && ts.isBinaryExpression(term) && term.operatorToken.kind === ts.SyntaxKind.PlusToken &&
            ts.isPropertyAccessExpression(term.left) && !term.left.questionDotToken &&
            term.left.expression.kind === ts.SyntaxKind.ThisKeyword && term.left.name.text === scalar.name.text &&
            named(term.right,'v'))
          emit(code,scalar.initializer,0)
          need(code.length === 1 && ['push','pushNull','getCell'].includes(code[0][0]))
          heapNames=['a','b']
          heapField=scalar.name.text
          heapMethod=method.name.text
          heapExtracted='c'
          code.push(['heapMethodAlloc',[heapField,heapMethod]])
          continue
        }
        if (alias) {
          for (const decl of [first,second,alias]) need(ts.isIdentifier(decl.name) && /^[abc]$/.test(decl.name.text) &&
            !decl.type && !decl.exclamationToken)
          const names = [first,second,alias].map((decl) => decl.name.text)
          need(new Set(names).size === 3 && alias.initializer && ts.isIdentifier(alias.initializer) &&
            alias.initializer.text === names[1] && first.initializer && ts.isObjectLiteralExpression(first.initializer) &&
            first.initializer.properties.length === 1 && second.initializer && ts.isObjectLiteralExpression(second.initializer) &&
            second.initializer.properties.length === 2)
          const [left] = first.initializer.properties
          const [right, link] = second.initializer.properties
          for (const property of [left,right,link]) need(ts.isPropertyAssignment(property) && ts.isIdentifier(property.name) &&
            isOwnHeapField(property.name.text))
          need(left.name.text === right.name.text && link.name.text !== left.name.text &&
            ts.isIdentifier(link.initializer) && link.initializer.text === names[0])
          emit(code,left.initializer,0)
          emit(code,right.initializer,0)
          need(code.length === 2 && code.every(([op]) => ['push','pushNull','getCell'].includes(op)))
          heapField = left.name.text
          heapLink = link.name.text
          heapNames = names
          code.push(['heapGraphAlloc',[heapField,heapLink]])
          continue
        }
        if (first.initializer && ts.isArrayLiteralExpression(first.initializer)) {
          for (const decl of [first,second]) need(ts.isIdentifier(decl.name) && /^[ab]$/.test(decl.name.text) &&
            !decl.type && !decl.exclamationToken)
          const entries=first.initializer.elements
          need(first.name.text !== second.name.text && second.initializer && ts.isIdentifier(second.initializer) &&
            second.initializer.text === first.name.text && entries.length >= 1 && entries.length <= 3)
          for (const entry of entries) {
            const start=code.length
            emit(code,entry,0)
            need(code.length === start+1 && ['push','pushNull','getCell'].includes(code[start][0]))
          }
          heapNames=[first.name.text,second.name.text]
          heapArrayLength=entries.length
          code.push(['heapArrayAlloc',heapArrayLength])
          continue
        }
        if (first.initializer && ts.isObjectLiteralExpression(first.initializer)) {
          for (const decl of [first, second]) need(ts.isIdentifier(decl.name) && /^[ab]$/.test(decl.name.text) &&
            !decl.type && !decl.exclamationToken)
          need(first.name.text !== second.name.text && second.initializer && ts.isIdentifier(second.initializer) &&
            second.initializer.text === first.name.text && first.initializer.properties.length === 1)
          const [prop] = first.initializer.properties
          need(ts.isPropertyAssignment(prop) && ts.isIdentifier(prop.name) && isOwnHeapField(prop.name.text))
          emit(code,prop.initializer,0)
          need(code.every(([op]) => op === 'push' || op === 'pushNull' || op === 'getCell'))
          heapField = prop.name.text
          heapNames = [first.name.text,second.name.text]
          code.push(['heapAlloc',heapField])
          continue
        }
        const pairs = list.declarations.map((decl) => {
          need(ts.isIdentifier(decl.name) && /^[ab]$/.test(decl.name.text) && !decl.type && !decl.exclamationToken &&
            decl.initializer && settledIntrinsic(decl.initializer,['race']))
          const labels = fixtureRequestLabels(decl.initializer)
          need(labels?.length === 2)
          return [decl.name.text,labels]
        })
        overlapNames = pairs.map(([name]) => name)
        need(overlapNames[0] !== overlapNames[1])
        code.push(['initOverlap',pairs.map(([,labels]) => labels)])
      } else if (customIterator && i === 2 && ts.isForOfStatement(stmt)) {
        const list=stmt.initializer
        need(!stmt.awaitModifier && named(stmt.expression,'iter') && ts.isVariableDeclarationList(list) &&
          (list.flags & ts.NodeFlags.BlockScoped) === ts.NodeFlags.Const && list.declarations.length === 1 &&
          named(list.declarations[0].name,'v') && !list.declarations[0].initializer && !list.declarations[0].type &&
          ts.isBlock(stmt.statement) && stmt.statement.statements.length >= 1 && stmt.statement.statements.length <= 4)
        const header=code.length
        const next=['customForNext',-1]
        code.push(next)
        customForBinding=true
        let end
        for (const [index,inner] of stmt.statement.statements.entries()){
          if(ts.isBreakStatement(inner) || ts.isContinueStatement(inner) || ts.isThrowStatement(inner)){
            need(index === stmt.statement.statements.length-1)
            if(ts.isThrowStatement(inner)){emit(code,inner.expression,0);end=['customForThrow']}
            else {need(!inner.label);end=ts.isBreakStatement(inner)?['customForBreak',-1]:['customForBack',header]}
          } else statementEffect(inner)
        }
        customForBinding=false
        end ??= ['customForBack',header]
        code.push(end)
        next[1]=code.length
        if(end[0]==='customForBreak')end[1]=code.length
        code.push(['customForEnd'])
      } else if (iterationClosures && i === 1) {
        need(ts.isForStatement(stmt) && stmt.initializer && ts.isVariableDeclarationList(stmt.initializer) &&
          (stmt.initializer.flags & ts.NodeFlags.BlockScoped) === ts.NodeFlags.Let && stmt.initializer.declarations.length === 1)
        const [iteration]=stmt.initializer.declarations
        const number=(node,value)=>node && ts.isNumericLiteral(node) && node.getText()===String(value)
        need(named(iteration.name,'i') && !iteration.type && !iteration.exclamationToken && number(iteration.initializer,0) &&
          stmt.condition && ts.isBinaryExpression(stmt.condition) && named(stmt.condition.left,'i') &&
          stmt.condition.operatorToken.kind === ts.SyntaxKind.LessThanToken && number(stmt.condition.right,2) &&
          stmt.incrementor && ts.isPostfixUnaryExpression(stmt.incrementor) && stmt.incrementor.operator === ts.SyntaxKind.PlusPlusToken &&
          named(stmt.incrementor.operand,'i') && ts.isBlock(stmt.statement) && stmt.statement.statements.length === 1)
        const [append]=stmt.statement.statements
        need(ts.isExpressionStatement(append) && ts.isCallExpression(append.expression))
        const call=append.expression
        need(!call.questionDotToken && !call.typeArguments && ts.isPropertyAccessExpression(call.expression) &&
          !call.expression.questionDotToken && named(call.expression.expression,'f') && named(call.expression.name,'push') &&
          call.arguments.length === 1)
        const label=closureBodyLabel(call.arguments[0],'i')
        code.push(['closureIterationInit',label],['closureIterationAllocate'],['closureIterationAllocate'])
      } else if (functionPort && (ts.isWhileStatement(stmt) || ts.isLabeledStatement(stmt))) {
        need(i < items.length - 1)
        loop(stmt, [])
      } else if (ts.isExpressionStatement(stmt) && (isCleanup || i < items.length - 1)) {
        statementEffect(stmt)
      } else {
        need(i === items.length - 1 && (ts.isReturnStatement(stmt) || ts.isThrowStatement(stmt)))
        emit(code, stmt.expression, 0)
        code.push([ts.isReturnStatement(stmt) ? 'return' : 'throw'])
      }
    }
    overlapNames = []
    closureNames = []
    iterationClosures = false
    customIterator = false
    heapNames = []
    heapField = undefined
    restDeclared = false
    restReady = false
    heapMethod = undefined
    heapExtracted = undefined
    heapLink = undefined
    heapForwarded = false
    heapArrayLength = 0
    return code
  }
  const last = all.at(-1)
  const protectedBlock = ts.isTryStatement(last)
  if (protectedBlock) need(last.catchClause
    ? functionPort && !last.catchClause.variableDeclaration
    : last.finallyBlock)
  const instructions = statements(protectedBlock ? last.tryBlock.statements : [last], false)
  const cleanup = protectedBlock && last.finallyBlock ? statements(last.finallyBlock.statements, true) : null
  loweringHelper = true
  const helper = helperBody ? statements(helperBody, false, helperDefaults) : null
  loweringHelper = false
  const handler = protectedBlock && last.catchClause ? statements(last.catchClause.block.statements, false) : null
  const plan = { format: functionPort ? pauseFunctionFormat : pauseFormat, initial, instructions, cleanup, helper,
    ...(handler === null ? {} : { handler }) }
  validatePlan(plan, functionPort, settledAwait)
  return plan
}

const exact = (obj, keys) => obj && typeof obj === 'object' && Object.keys(obj).sort().join() === keys

function validatePlan(plan, functionPort = false, settledAwait = false) {
  need((exact(plan, 'cleanup,format,helper,initial,instructions') ||
    functionPort && exact(plan, 'cleanup,format,handler,helper,initial,instructions')) &&
    plan.format === (functionPort ? pauseFunctionFormat : pauseFormat) &&
    (functionPort ? plan.initial === null : plan.initial === null || numeric(plan.initial)))
  let calls = 0
  let parameterCount
  let loops = false
  function block(rows, isCleanup, isHelper = false) {
    need(Array.isArray(rows) && rows.length >= 2 && rows.length <= 42)
    // Compiler-shaped conditionals pair their else entry with the preceding
    // then-arm jump. Admit only disjoint or fully nested conditional regions.
    const regions = []
    const paired = new Set()
    for (const [index, entry] of rows.entries()) {
      if (entry?.[0] !== 'ifFalse') continue
      const alternate = entry[1]
      const exit = rows[alternate - 1]
      need(Number.isInteger(alternate) && alternate > index + 2 && alternate < rows.length &&
        exit?.[0] === 'jump' && Number.isInteger(exit[1]) && exit[1] > alternate && exit[1] < rows.length &&
        !paired.has(alternate - 1))
      paired.add(alternate - 1)
      for (const [start, mid, end] of regions)
        need(index >= end || (index > start && index < end && exit[1] <= (index < mid ? mid - 1 : end)))
      regions.push([index, alternate, exit[1]])
    }
    need(rows.every((row, index) => row?.[0] !== 'jump' || paired.has(index)))
    if (admitLoops(rows, need)) { need(functionPort && !isHelper); loops = true }
    const prefix = isHelper ? helperDefaultPrefix(rows, parameterCount, need).pc : 0
    const depths = new Map([[prefix, 0]])
    function edge(target, depth) {
      need(!depths.has(target) || depths.get(target) === depth)
      depths.set(target, depth)
    }
    for (const [i, row] of rows.entries()) {
      if (i < prefix) continue
      need(depths.has(i) && Array.isArray(row) && (row.length === 1 || row.length === 2 || row.length === 3 && ['loopFalse', 'loopBreak', 'loopContinue', 'loopOverride', 'callHelper', 'awaitThenSettled', 'awaitSettledChain', 'awaitAllIndex', 'awaitAllRequests','awaitAllSettledRequests','optionalComputedStart','optionalCallStart'].includes(row[0]) || row[0] === 'loopProtect' && (row.length === 4 || row.length === 5) || row[0] === 'callHelper' && (row.length === 4 || row.length === 5) || ['awaitThenSettled','awaitAllSettledField'].includes(row[0]) && row.length === 4))
      const depth = depths.get(i)
      const [op, arg] = row
      const next = (d) => edge(i + 1, d)
      function target(d, allowLabel = false) {
        need((row.length === 2 || allowLabel && row.length === 3) && Number.isInteger(arg) && arg > i + 1 && arg < rows.length)
        edge(arg, d)
      }
      function targetLoopContinuation(targetIndex, stackHeight, allowLabel = false) {
        need((row.length === 2 || allowLabel && row.length === 3) && Number.isInteger(targetIndex) && targetIndex > i && targetIndex < rows.length)
        edge(targetIndex, stackHeight)
      }
      if (unary.has(op)) {
        need(row.length === 2 && (op === 'push' ? numeric(arg) || typeof arg === 'boolean' : validLabel(arg)))
        next(depth + 1)
      } else if (shortCircuit.has(op) || functionPort && op === 'ifFalse') {
        need(depth >= 1 && (op !== '??' || functionPort))
        target(op === 'ifFalse' ? depth - 1 : depth)
        next(depth - 1)
      } else if (functionPort && op === 'loopFalse') {
        need(depth === 1)
        target(0, true)
        next(0)
      } else if (functionPort && (op === 'loopProtect' || op === 'loopResume')) {
        need(depth === 0)
        next(0)
      } else if (functionPort && (op === 'loopReturn' || op === 'loopThrow')) {
        need(depth === 1)
        next(0)
      } else if (functionPort && op === 'loopOverride') {
        need(depth === 0)
        if (arg > i) { need(arg < rows.length); edge(arg,0) }
        else need(depths.get(arg) === 0)
      } else if (functionPort && op === 'loopIfFalse') {
        need(depth === 1)
        targetLoopContinuation(arg, 0)
        next(0)
      } else if (functionPort && op === 'loopBreak') {
        need(depth === 0)
        targetLoopContinuation(arg, 0, true)
      } else if (functionPort && (op === 'loopBack' || op === 'loopContinue')) {
        need(depth === 0 && depths.get(arg) === 0)
      } else if (functionPort && op === 'jump') {
        target(depth)
      } else if (isBinary(op, functionPort)) {
        need(row.length === 1 && depth >= 2)
        next(depth - 1)
      } else if (op === 'drop' || functionPort && op === 'observe') {
        need(row.length === 1 && depth === 1)
        next(depth - 1)
      } else if (op === 'getCell') {
        need(row.length === 1 && (functionPort || plan.initial !== null))
        next(depth + 1)
      } else if (op === 'setCell') {
        need(row.length === 1 && (functionPort || plan.initial !== null) && depth >= 1)
        next(depth)
      } else if (['customForNext','customForValue','customForBreak','customForBack','customForThrow','customForEnd'].includes(op)) {
        need(functionPort && settledAwait)
        if (op === 'customForNext') { target(0); next(0) }
        else if (op === 'customForValue') next(depth+1)
        else if (op === 'customForEnd') next(0)
        else if (op === 'customForBreak') {need(depth===0);edge(arg,0)}
        else if (op === 'customForBack') need(depth===0 && depths.get(arg)===0)
        else need(depth===1)
      } else if (['customIteratorInit','customIteratorNext','customIteratorClose'].includes(op)) {
        need(functionPort && settledAwait && row.length === (op === 'customIteratorInit' ? 2 : 1))
        next(depth + (op === 'customIteratorNext' ? 1 : 0))
      } else if (['arrayIteratorStart','arrayIteratorAdvance','arrayIteratorEnd','arrayIteratorRest'].includes(op)) {
        need(functionPort && settledAwait && row.length === (['arrayIteratorEnd','arrayIteratorRest'].includes(op) ? 1 : 2))
        next(depth + (op === 'arrayIteratorAdvance' && arg === 'take' ? 1 : 0))
      } else if (['arrayRestRead','arrayRestLength','arrayRestHas','arrayRestUndefined'].includes(op)) {
        need(functionPort && settledAwait && row.length === (op === 'arrayRestLength' ? 1 : 2))
        next(depth+1)
      } else if (['heapRestCopy','heapRestRead','heapRestHas','heapRestRefSame'].includes(op)) {
        need(functionPort && settledAwait && row.length === 2)
        next(depth+(op === 'heapRestCopy' ? 0 : 1))
      } else if (op === 'heapDestructureRead') {
        need(functionPort && settledAwait && row.length === 2)
        next(depth+1)
      } else if (op === 'defaultUndefined') {
        need(functionPort && settledAwait && depth >= 1)
        target(depth)
        next(depth-1)
      } else if (['lexEnter','lexInit','lexRead','lexWrite','lexLeave'].includes(op)) {
        need(functionPort && settledAwait && row.length === (op === 'lexEnter' ? 2 : 1) &&
          (op === 'lexInit' || op === 'lexWrite' ? depth >= 1 : true))
        next(depth + (op === 'lexInit' ? -1 : op === 'lexRead' ? 1 : 0))
      } else if (['heapMethodAlloc','heapMethodTarget','heapMethodCall'].includes(op)) {
        need(functionPort && settledAwait && row.length === (op === 'heapMethodCall' ? 1 : 2) &&
          (op === 'heapMethodTarget' || depth >= 1))
        next(depth - (op === 'heapMethodAlloc' ? 1 : 0))
      } else if (op === 'closureIterationInit' || op === 'closureIterationAllocate') {
        need(functionPort && settledAwait && row.length === (op === 'closureIterationInit' ? 2 : 1) && depth === 0)
        next(0)
      } else if (['closureAllocate','closureSame','closureCall'].includes(op)) {
        need(functionPort && settledAwait && row.length === 2 &&
          (op === 'closureAllocate' ? depth >= 2 : op === 'closureCall' ? depth >= 1 : true))
        next(depth + (op === 'closureAllocate' ? -2 : op === 'closureSame' ? 1 : 0))
      } else if ((op === 'optionalComputedStart' || op === 'optionalCallStart')) {
        need(functionPort && settledAwait && row.length === 3 && Number.isInteger(row[2]) &&
          row[2] > i+2 && row[2] < rows.length && rows[row[2]-1][0] === (op === 'optionalCallStart' ? 'optionalCallInvoke' : 'optionalComputedSelect'))
        edge(row[2],depth+1)
        next(depth)
      } else if (op === 'optionalCallInvoke') {
        need(functionPort && settledAwait && row.length === 1 && depth >= 1)
        next(depth)
      } else if (op === 'optionalComputedSelect') {
        need(functionPort && settledAwait && row.length === 2 && depth >= 1)
        next(depth)
      } else if (op === 'optionalOwn' || op === 'optionalNested' || op === 'optionalIsUndefined') {
        need(functionPort && settledAwait && (op !== 'optionalIsUndefined' ? row.length === 2 : row.length === 1 && depth >= 1))
        next(depth + (op === 'optionalIsUndefined' ? 0 : 1))
      } else if (op.startsWith('heapArray')) {
        need(functionPort && settledAwait && row.length === 2 &&
          (op === 'heapArrayAlloc' ? depth >= arg : ['heapArrayWrite','heapArrayResizeDynamic'].includes(op) ? depth >= 1 : true))
        next(depth + (op === 'heapArrayAlloc' ? -arg : ['heapArrayWrite','heapArrayResizeDynamic'].includes(op) ? 0 : 1))
      } else if (op.startsWith('heapComputed')) {
        need(functionPort && settledAwait && (op === 'heapComputedWrite' || op === 'heapComputedSelect' ? depth >= 1 : true))
        next(depth + (op === 'heapComputedSelect' ? -1 : op === 'heapComputedRead' ? 1 : 0))
      } else if (['awaitBoolean','awaitScalar','awaitValue','awaitExactValue','awaitBigIntValue'].includes(op)) {
        need(functionPort && settledAwait && row.length === 2 && validLabel(arg))
        next(depth+1)
      } else if (op === 'heapForward') {
        need(functionPort && settledAwait && row.length === 1 && depth === 0)
        next(0)
      } else if (['heapGraphAlloc','heapAlloc','heapRead','heapWrite','heapSame','heapDelete','heapHas'].includes(op)) {
        need(functionPort && settledAwait && row.length === 2 &&
          (op === 'heapGraphAlloc' ? depth >= 2 : ['heapAlloc','heapWrite'].includes(op) ? depth >= 1 : true))
        next(depth + (op === 'heapGraphAlloc' ? -2 : op === 'heapAlloc' ? -1 : op === 'heapWrite' ? 0 : 1))
      } else if (op === 'initOverlap' || op === 'awaitOverlap') {
        need(functionPort && settledAwait && row.length === 2)
        next(depth + (op === 'awaitOverlap' ? 1 : 0))
      } else if (['awaitRaceRequests','awaitAnyRequests','awaitAllRequests','awaitAllSettledRequests'].includes(op)) {
        need(functionPort && settledAwait && ((op === 'awaitAllRequests' || op === 'awaitAllSettledRequests') ? row.length === 3 && Number.isInteger(row[2]) && row[2] >= 0 && row[2] < arg?.length : row.length === 2) &&
          Array.isArray(arg) && arg.length >= 1 && arg.length <= 4 && Array.from(arg).every(validLabel))
        next(depth+1)
      } else if (['awaitAllIndex','awaitRace','awaitAny','awaitAllSettledField'].includes(op)) {
        need(functionPort && settledAwait && depth >= 2)
        admitAggregate(row, need)
        next(depth - 1)
      } else if (isSettledAwait(op)) {
        need(functionPort && settledAwait && depth >= 1)
        admitSettledAwait(row, need)
        next(depth)
      } else if (functionPort && op === 'pushNull') {
        need(row.length === 1)
        next(depth + 1)
      } else if (op === 'callHelper') {
        const { arity, count } = helperCallShape(row, functionPort, plan.helper, need)
        need(!isHelper && ++calls <= 2 && depth >= count &&
          (parameterCount === undefined || parameterCount === arity))
        parameterCount = arity
        next(depth + 1 - count)
      } else if (isRestRead(op)) {
        need(functionPort)
        admitRestRead(row, isHelper, rows, need)
        next(depth + 1)
      } else if (op === 'getHelperParam') {
        need(functionPort && isHelper && row.length === 2 && Number.isInteger(arg) && arg >= 0 && arg < parameterCount)
        next(depth + 1)
      } else {
        need((op === 'return' || op === 'throw') && i === rows.length - 1 && row.length === 1 && depth === 1)
        edge(rows.length, 0)
      }
    }
    need(depths.get(rows.length) === 0 && ['return', 'throw', ...(isCleanup ? ['drop', ...(functionPort ? ['observe'] : [])] : [])].includes(rows.at(-1)[0]))
  }
  block(plan.instructions, false)
  if (plan.cleanup !== null) block(plan.cleanup, true)
  if (Object.hasOwn(plan, 'handler')) block(plan.handler, false)
  if (plan.helper !== null) {
    need((functionPort || plan.initial !== null) && calls >= 1)
    block(plan.helper, false, true)
  }
  if (loops) need([plan.instructions, plan.cleanup, plan.handler].every((rows) =>
    !rows || rows.every(([op]) => op !== 'callHelper')))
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
function drive(plan, replies, input, tape) {
  let used = 0
  let fuel = executionStepLimit
  let cell = plan.format === pauseFunctionFormat ? input : plan.initial
  function runBlock(rows, offset, phase, parameters = [], enterAt = 0, rest = null) {
    const stack = []
    let loopPending = null
    for (let pc = enterAt; pc < rows.length; pc++) {
      need(--fuel >= 0)
      const [op, arg] = rows[pc]
      if (op === 'push') stack.push(arg)
      else if (op === 'await') {
        const step = pauseOccurrence(pc + offset, replies, used)
        if (used === replies.length) return { kind: 'pause', step, label: arg }
        const answer = replies[used++]
        validateAnswer(answer, step)
        if (answer.kind === 'reject') return completion('throw', answer.value)
        stack.push(answer.value)
      } else if (op === 'callHelper') {
        // The caller's operand stack remains live while the bounded nested
        // frame steps. Pure replay reconstructs both from the reply journal.
        const entry = bindHelperParameters(stack, rows[pc], plan.helper, cell, need)
        if (entry.error) return entry.error
        const resolved = runBlock(plan.helper, helperOffset(plan, phase, pc), 'helper', entry.parameters, entry.pc, entry.rest)
        if (resolved.kind !== 'return') return resolved
        stack.push(resolved.value)
      } else if (op === 'pushNull') stack.push(null)
      else if (op === 'getHelperParam') stack.push(parameters[arg])
      else if (isRestRead(op)) stack.push(readRest(rows[pc], rest))
      else if (op === 'loopProtect') {
        loopPending = makeLoopPending(rows[pc],cell)
      } else if (op === 'loopOverride') {
        const selected=afterCleanup(loopPending.record,completion(rows[pc][2],null))
        need(selected.kind === rows[pc][2])
        loopPending=null
        pc=arg-1
      } else if (op === 'loopResume') {
        const selected = afterCleanup(loopPending.record, completion('normal'))
        need(selected.kind === 'break' || selected.kind === 'continue')
        pc = loopPending.target - 1
        loopPending = null
      } else if (op === 'loopReturn' || op === 'loopThrow') {
        return afterCleanup(loopPending.record, completion(op === 'loopReturn' ? 'return' : 'throw', stack.pop()))
      } else if (op === 'jump' || op === 'loopBack' || op === 'loopBreak' || op === 'loopContinue') pc = arg - 1
      else if (op === 'ifFalse' || op === 'loopFalse' || op === 'loopIfFalse') { if (!stack.pop()) pc = arg - 1 }
      else if (shortCircuit.has(op)) {
        const lhs = stack.at(-1)
        if (skipLazyRight(op, lhs)) pc = arg - 1
        else stack.pop()
      } else if (isBinary(op, plan.format === pauseFunctionFormat)) {
        const right = stack.pop()
        const left = stack.pop()
        const value = applyEagerOperator(op, left, right, need)
        if (plan.format === pauseFunctionFormat) {
          // Numeric specials may be inspected internally but cannot cross
          // the result or observation port. Arithmetic bounds still apply.
          need(typeof value === 'boolean' || typeof value === 'number' &&
            (!Number.isFinite(value) || Math.abs(value) <= 1_000_000))
        } else need(numeric(value))
        stack.push(value)
      } else if (op === 'drop') stack.pop()
      else if (op === 'observe') observeScalar(tape, stack.pop(), need)
      else if (op === 'getCell') stack.push(cell)
      else if (op === 'setCell') cell = stack.at(-1)
      else return completion(op, stack.pop())
    }
    return completion('normal')
  }
  const pending = runBlock(plan.instructions, 0, 'body')
  if (pending.kind === 'pause') return pending
  let result = pending
  if (handlerAccepts(result, Object.hasOwn(plan, 'handler'))) {
    result = runBlock(plan.handler, plan.instructions.length + (plan.cleanup?.length ?? 0) + (plan.helper?.length ?? 0), 'handler')
    if (result.kind === 'pause') return result
  }
  if (plan.cleanup !== null) {
    const cleanup = runBlock(plan.cleanup, plan.instructions.length, 'cleanup')
    if (cleanup.kind === 'pause') return cleanup
    result = afterCleanup(result, cleanup)
  }
  need(used === replies.length)
  return result
}

const pin = (plan) => JSON.stringify([plan.format, plan.initial, plan.instructions, plan.cleanup, plan.helper,
  ...(Object.hasOwn(plan, 'handler') ? [plan.handler] : [])])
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
    checkpoint.plan === pin(plan) && Array.isArray(checkpoint.replies) && checkpoint.replies.length <= executionStepLimit)
  const previous = drive(plan, checkpoint.replies)
  need(previous.kind === 'pause')
  validateAnswer(answer, previous.step)
  const replies = [...checkpoint.replies, { kind: answer.kind, step: answer.step, value: answer.value }]
  return checkpointed(drive(plan, replies), plan, replies)
}

// Function observations are returned only when the invocation completes.
// During pure replay the tape is rebuilt, not sent to an external sink.
function pauseFunctionStep(plan, input, replies) {
  const tape = []
  const result = drive(plan, replies, input, tape)
  if (result.kind !== 'pause') return finishFunction(result, tape, need)
  return { ...result, checkpoint: { format: pauseFunctionFormat, plan: pin(plan), input, replies } }
}

export function startPauseFunction(plan, input) {
  validatePlan(plan, true)
  need(numeric(input))
  return pauseFunctionStep(plan, input, [])
}

export function resumePauseFunction(plan, checkpoint, answer) {
  validatePlan(plan, true)
  need(exact(checkpoint, 'format,input,plan,replies') && checkpoint.format === pauseFunctionFormat &&
    checkpoint.plan === pin(plan) && numeric(checkpoint.input) &&
    Array.isArray(checkpoint.replies) && checkpoint.replies.length <= executionStepLimit)
  const previous = drive(plan, checkpoint.replies, checkpoint.input, [])
  need(previous.kind === 'pause')
  validateAnswer(answer, previous.step)
  return pauseFunctionStep(plan, checkpoint.input,
    [...checkpoint.replies, { kind: answer.kind, step: answer.step, value: answer.value }])
}

// Synchronous calls use the same already-admitted stack VM, but reject any
// suspension-capable instruction even if unreachable. No source is evaluated.
export function runStackFunction(plan, input) {
  validatePlan(plan, true)
  need(plan.helper === null && [plan.instructions, plan.cleanup, plan.handler ?? null].every((segment) =>
    segment === null || segment.every(([op]) => op !== 'await' && op !== 'callHelper')))
  const result = startPauseFunction(plan, input)
  need(result.kind !== 'pause')
  return result
}
