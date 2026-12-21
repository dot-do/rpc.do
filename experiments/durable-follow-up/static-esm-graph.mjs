import { asyncFromSyncGraphFormat, asyncIteratorGraphFormat, asyncIteratorOps, describeOwnedAsyncIterator } from './owned-async-iterator.mjs'
import { resumableIteratorGraphFormat, resumableIteratorOps, describeResumableIterator } from './owned-resumable-custom-iterator.mjs'
import { compileOwnedResumableForOf } from './owned-resumable-for-of-lowering.mjs'
import { loopUnionCatchGraphFormat, loopSymbolCatchGraphFormat, loopRecordCatchGraphFormat, loopGroundCatchGraphFormat, loopSpecialCatchGraphFormat, loopExactCatchGraphFormat, loopMixedCatchGraphFormat, loopOwnedErrorGraphFormat, loopAwaitCatchFinallyGraphFormat, loopCatchFinallyGraphFormat, loopDoubleAwaitFinallyGraphFormat, loopNestedFinallyGraphFormat, loopAwaitFinallyGraphFormat, loopFinallyGraphFormat, loopGraphFormat, loopOps, describeOwnedResumableForOf } from './owned-resumable-for-of.mjs'
import { compileOwnedArrayContinuation } from './owned-resumable-array-cursor-lowering.mjs'
import { cursorGraphFormat, cursorOps, describeOwnedArrayContinuation } from './owned-resumable-array-cursor.mjs'
import { describeOwnedClassArrayComposition, describeOwnedLocalClassArrayComposition, describeOwnedIntrinsicClassArrayComposition } from './owned-class-array-composition.mjs'
import { validComputedAll, validComputedAggregateProgram } from './promise-reaction.mjs'
import { validOwnedThenable, ownedThenableKind, validOwnedPromiseExecutor, validOwnedAsyncReturn } from './owned-thenable.mjs'
import { validIntrinsicImportJoin, describeDeferredIntrinsicDag, describeSharedDeferredIntrinsicDag, describeEagerDeferredIntrinsicDag } from './intrinsic-import-topology.mjs'
import { checkOwnedAsyncDirect, validOwnedAsyncGenerator, validOwnedAsyncHead, validOwnedEarlyAsyncBody, asyncPulseValues } from './owned-async-generator.mjs'
import { validOwnedGeneratorPlan, ownedGeneratorInput, ownedGeneratorValue, ownedGeneratorRequestLimit } from './owned-generator-iterator.mjs'
import { validOwnedIterator } from './owned-iterator.mjs'
import { ownedSymbolBinding } from './owned-property-key.mjs'
import { ownedRecordGraphFormat, ownedRecordAliasGraphFormat, ownedRecordNestedGraphFormat, ownedRecordCallableGraphFormat, ownedRecordOrdinaryGraphFormat, ownedRecordMethodGraphFormat, ownedRecordArgumentGraphFormat, ownedRecordPrototypeGraphFormat, ownedRecordAccessorGraphFormat, ownedRecordSetterGraphFormat, ownedRecordUpdateGraphFormat, ownedRecordClassGraphFormat, ownedClassArrayCompositionGraphFormat, ownedLocalClassArrayCompositionGraphFormat, ownedIntrinsicClassArrayCompositionGraphFormat, ownedMultiResumeClassArrayGraphFormat, ownedResumableClassArrayGraphFormat, ownedImportedConstructorGraphFormat, ownedRecordDerivedGraphFormat, ownedRecordSuperGraphFormat, ownedRecordPrivateGraphFormat, ownedRecordDerivedPrivateGraphFormat, ownedRecordKeyGraphFormat, ownedRecordOwnKeysGraphFormat, ownedRecordDescriptorGraphFormat, ownedRecordIntegrityGraphFormat, ownedRecordArrayGraphFormat, ownedRecordArraySpreadGraphFormat, ownedRecordArrayDefaultsGraphFormat, ownedRecordArrayBindingGraphFormat, ownedArrayForOfGraphFormat, ownedIteratorGraphFormat, ownedGeneratorIteratorGraphFormat, ownedGeneratorDirectGraphFormat, ownedAsyncGeneratorGraphFormat, ownedAsyncCompletionGraphFormat, ownedQueuedAsyncGraphFormat, ownedQueuedAsyncTapesGraphFormat, validOwnedForOfBody, validOwnedArrayPattern, hasOwnedArrayDefaults, validOwnedArrayElements, ownedDataFlags, validOwnedDescriptor, ownedPrivateName, validOwnedPrivateClass, validOwnedDerived,  validOwnedClass, ownedClassPrototypeKey,  validOwnedSetter,  validOwnedGetter,  validOwnedArgumentTree, mapOwnedArgumentTree,  createOwnedMethodBindings, validOwnedOrdinary, validOwnedActuals, ownedArity, ownedRecordPath, ownedRecordName, ownedRecordKey, validOwnedProgram, validOwnedScalarLiteral, compileOwnedRecordGraph } from './owned-record.mjs'
import { isBoundedRecursiveBody, boundedRecursiveArgument, isBoundedOrdinaryLeaf, isBoundedOrdinaryCaller, boundedNumericCallable, ordinaryCallDepth, isBoundedOrdinaryPair, isBoundedOrdinaryChoice, isBoundedExpressionBody, ordinaryCallBudget, ordinaryCallees, ordinaryArity, ordinaryCallSites, ordinaryHasDefault, ordinaryHasFirstDefault, ordinaryNullable, ordinaryResultType, ordinarySiteMatches, boundedScalarString, usesUnshadowedUndefined, boundedBigIntDecimal, ordinaryRest, ordinaryStrictTuple } from './bounded-recursion.mjs'
import { isClosureDelta, closureArgumentName, closureNumber, closureStageBindings } from './closure-transition.mjs'
import { jsonModuleId, hasExactJsonAttribute, linkedJsonNamespacePolicy, prepareNamespaceJsonHost } from './json-import.mjs'
import { createImportMetaRegistry } from './import-meta.mjs'
import ts from 'typescript'
import { bindingProjectionMode, settledAggregateOpcode, pendingAggregateSpec, pendingGroupSites } from './settled-aggregate.mjs'
import { isScalarReaction, isTwoStageScalarChain, isBoundedScalarChain, isAdoptingScalarChain, isScalarFinalizer, isTwoSettledScalarInputs, maxIntrinsicReactionStages, intrinsicSiblingTopology, describeIntrinsicDependencyGraph } from './promise-reaction.mjs'

export const unicodeNamespaceExportsGraphFormat = 'portable-esm-quoted-namespace-export/2'
// ECMA-262 (2026), ModuleExportName early errors reject unpaired surrogates.
// https://tc39.es/ecma262/2026/multipage/ecmascript-language-scripts-and-modules.html#sec-module-semantics-static-semantics-early-errors
export function unicodeExportName(value) {
  if (typeof value !== 'string' || value.length < 1 || value.length > 32) return false
  // Integer-only property names are outside this profile. The Node control
  // enumerated '2' before '10', unlike the spec's code-unit namespace list.
  if (/^(0|[1-9][0-9]*)$/.test(value)) return false
  for (let i = 0; i < value.length; i++) {
    const unit = value.charCodeAt(i)
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(++i)
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false
    } else if (unit >= 0xdc00 && unit <= 0xdfff) return false
  }
  return true
}
export const quotedNamespaceExportsGraphFormat = 'portable-esm-quoted-namespace-export/1'
export const quotedExportName = (name) => typeof name === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(name)
export const namespaceExportsGraphFormat = 'portable-esm-namespace-export/1'
export const dynamicBlockedGraphFormat = 'portable-esm-bundle-dynamic-wait-cycle/1'
export const dynamicEagerDeferredIntrinsicGraphFormat = 'portable-esm-eager-deferred-intrinsic-dag/1'
export const dynamicIntrinsicCondensationGraphFormat = 'portable-esm-bundle-intrinsic-condensation/1'
export const dynamicSharedIntrinsicDagGraphFormat = 'portable-esm-bundle-shared-intrinsic-dependency-dag/1'
export const dynamicIntrinsicDagGraphFormat = 'portable-esm-bundle-intrinsic-dependency-dag/1'
export const dynamicIntrinsicBranchesGraphFormat = 'portable-esm-bundle-intrinsic-branches/1'
export const dynamicBranchGraphFormat = 'portable-esm-bundle-two-importers/1'
export const dynamicJoinGraphFormat = 'portable-esm-bundle-joined-import/1'
export const dynamicCatchGraphFormat = 'portable-esm-bundle-caught-import/1'
export const dynamicGraphFormat = 'portable-esm-bundle-dynamic-import/1'
export const explicitRequestsGraphFormat = 'portable-esm-static-source-requests/1'
export const pendingOverlapRejectionGraphFormat = 'portable-esm-fixture-pending-groups-scc/2'
export const pendingGroupsGraphFormat = 'portable-esm-fixture-pending-groups-scc/1'
export const pendingSequenceGraphFormat = 'portable-esm-fixture-pending-sequence-scc/1'
export const pendingBoundedGraphFormat = 'portable-esm-fixture-pending-bounded-scc/1'
export const pendingAllSettledGraphFormat = 'portable-esm-fixture-pending-all-settled-scc/1'
export const pendingAllGraphFormat = 'portable-esm-fixture-pending-all-scc/1'
export const pendingAnyGraphFormat = 'portable-esm-fixture-pending-any-scc/1'
export const pendingRaceGraphFormat = 'portable-esm-fixture-pending-race-scc/1'
export const intrinsicAnyGraphFormat = 'portable-esm-intrinsic-any-scc/1'
export const intrinsicAllSettledGraphFormat = 'portable-esm-intrinsic-all-settled-scc/1'
export const intrinsicRaceGraphFormat = 'portable-esm-intrinsic-race-scc/1'
export const intrinsicAllGraphFormat = 'portable-esm-intrinsic-all-scc/1'
export const intrinsicFinallyGraphFormat = 'portable-esm-intrinsic-finally-scc/1'
export const computedAggregateGraphFormat = 'portable-esm-computed-aggregate-dag/1'
export const computedAllGraphFormat = 'portable-esm-computed-all-dag/1'
export const ownedNestedThenableGraphFormat = 'portable-esm-owned-thenable-dag/3'
export const ownedThenPropertyGraphFormat = 'portable-esm-owned-thenable-dag/2'
export const ownedThenableGraphFormat = 'portable-esm-owned-thenable-dag/1'
export const intrinsicCondensationGraphFormat = 'portable-esm-intrinsic-condensation/1'
export const intrinsicDependencyDagGraphFormat = 'portable-esm-intrinsic-dependency-dag/1'
export const intrinsicCompetingSiblingsGraphFormat = 'portable-esm-intrinsic-sibling-dag/2'
export const intrinsicSiblingsGraphFormat = 'portable-esm-intrinsic-sibling-dag/1'
export const adoptingOutcomeGraphFormat = 'portable-esm-intrinsic-adoption-scc/2'
export const adoptingChainGraphFormat = 'portable-esm-intrinsic-adoption-scc/1'
export const boundedChainGraphFormat = 'portable-esm-intrinsic-bounded-chain-scc/1'
export const intrinsicChainGraphFormat = 'portable-esm-intrinsic-chain-scc/1'
export const intrinsicBranchGraphFormat = 'portable-esm-intrinsic-branch-scc/1'
export const intrinsicThenGraphFormat = 'portable-esm-intrinsic-then-scc/1'
export const intrinsicBindStatusGraphFormat = 'portable-esm-intrinsic-bind-projection-scc/2'
export const intrinsicBindProjectionGraphFormat = 'portable-esm-intrinsic-bind-projection-scc/1'
export const intrinsicBindAdoptionGraphFormat = 'portable-esm-intrinsic-bind-adoption-scc/1'
export const intrinsicBindChainGraphFormat = 'portable-esm-intrinsic-bind-chain-scc/1'
export const intrinsicBindNullGraphFormat = 'portable-esm-intrinsic-bind-scc/2'
export const intrinsicBindGraphFormat = 'portable-esm-intrinsic-bind-scc/1'
export const intrinsicPromiseGraphFormat = 'portable-esm-intrinsic-promise-scc/1'
export const asyncOpenDependentSccGraphFormat = 'portable-esm-open-scc-dependent-dag/1'
export const asyncOpenDagSccGraphFormat = 'portable-esm-open-scc-async-dag/1'
export const asyncOpenSiblingSccGraphFormat = 'portable-esm-two-await-open-sibling/1'
export const asyncOpenTwoSccGraphFormat = 'portable-esm-two-await-open-scc/1'
export const asyncOpenSccGraphFormat = 'portable-esm-one-await-open-scc/1'
export const structuralSccGraphFormat = 'portable-esm-one-await-closed-scc/1'
export const figureEightGraphFormat = 'portable-esm-one-await-figure-eight-scc/1'
export const twoChordGraphFormat = 'portable-esm-one-await-two-chord-scc/1'
export const parallelChordGraphFormat = 'portable-esm-parallel-await-chord-scc/1'
export const chordGraphFormat = 'portable-esm-one-await-chord-scc/1'
export const ringCycleGraphFormat = 'portable-esm-one-await-ring-scc/1'
export const pairedCycleGraphFormat = 'portable-esm-one-await-paired-scc/1'
export const asyncNamespaceGraphFormat = 'portable-esm-queued-namespace-dag/1'
export const namespaceGraphFormatV2 = 'portable-esm-namespace-graph/2'
export const namespaceAsyncGraphFormat = 'portable-esm-namespace-async-dependency/1'
export const namespaceCallableGraphFormat = 'portable-esm-namespace-live-callable/1'
const isDefaultCallableFormat = (format) => format === defaultCallableGraphFormat || format === namespaceCallableGraphFormat || format === namespaceGraphFormatV2
export const defaultCallableGraphFormat = 'portable-esm-default-callable/1'
export const importMetaGraphFormat = 'portable-esm-logical-import-meta/1'
export const namespaceReflectionGraphFormat = 'portable-esm-namespace-reflection/1'
export const namespaceGraphFormat = 'portable-esm-static-namespace/1'
export const reexportGraphFormat = 'portable-esm-static-reexports/1'
export const staticGraphFormat = 'portable-esm-static-graph/1'
export const asyncGraphFormat = 'portable-esm-one-await-dag/1'
export const queuedGraphFormat = 'portable-esm-queued-await-dag/1'
const reserved = (s) => s === 'observe' || s === 'pause'
function check(ok, message = 'Unsupported syntax') { if (!ok) throw Error(message) }
const name = (s) => typeof s === 'string' && /^[a-z][a-z0-9]{0,23}$/.test(s) &&
  !('await break case catch class const continue debugger default delete do else enum eval export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield arguments'.split(' ').includes(s))
const path = (s) => typeof s === 'string' && /^\.\/[a-z][a-z0-9]{0,23}\.m?js$/.test(s)
const number = (n) => Number.isInteger(n) && n >= 0 && n <= 9999
function parseScalarReaction(arrow, branch, adopting = false, adoptingOutcome = false, observed=false) {
  if (branch && ts.isIdentifier(arrow) && arrow.text === 'undefined') return null
  check(ts.isArrowFunction(arrow) && !arrow.modifiers?.length && !arrow.typeParameters?.length &&
    !arrow.type && arrow.parameters.length === 1, 'Expected a bounded scalar reaction')
  const param = arrow.parameters[0]
  let body = arrow.body, adoption
  check(!param.dotDotDotToken && !param.questionToken && !param.initializer && !param.type &&
    !param.modifiers?.length && ts.isIdentifier(param.name), 'Expected one scalar parameter')
  let marker, abrupt
  if(observed&&ts.isBlock(body)&&body.statements.length===2){
    const [before,complete]=body.statements
    const markerCall=ts.isExpressionStatement(before)?before.expression:null
    check(markerCall&&ts.isCallExpression(markerCall)&&!markerCall.questionDotToken&&!markerCall.typeArguments&&
      ts.isIdentifier(markerCall.expression)&&markerCall.expression.text==='observe'&&param.name.text!=='observe'&&
      markerCall.arguments.length===1&&ts.isNumericLiteral(markerCall.arguments[0])&&number(Number(markerCall.arguments[0].text)),
      'Expected one bounded computation observation')
    marker=Number(markerCall.arguments[0].text)
    check((ts.isReturnStatement(complete)||ts.isThrowStatement(complete))&&complete.expression,'Expected computation completion')
    if(ts.isThrowStatement(complete))abrupt=complete.expression
    else body=complete.expression
  }
  const tagged=recipe=>marker===undefined?recipe:['mark',marker,recipe]
  if (abrupt||branch && ts.isBlock(body) && body.statements.length === 1 && ts.isThrowStatement(body.statements[0])) {
    const value = abrupt??body.statements[0].expression
    if (ts.isIdentifier(value) && value.text === param.name.text) return tagged(['throw-input'])
    check(ts.isNumericLiteral(value) && number(Number(value.text)), 'Expected bounded scalar throw')
    return tagged(['throw', Number(value.text)])
  }
  if (adopting && ts.isCallExpression(body)) {
    const callee = body.expression
    check(!body.questionDotToken && !body.typeArguments && ts.isPropertyAccessExpression(callee) &&
      !callee.questionDotToken && (callee.name.text === 'resolve' || (adoptingOutcome && callee.name.text === 'reject')) &&
      ts.isIdentifier(callee.expression) && callee.expression.text === 'Promise' &&
      param.name.text !== 'Promise' && body.arguments.length === 1,
      'Expected pristine intrinsic Promise.resolve in adoption handler')
    body = body.arguments[0]
    adoption = callee.name.text === 'resolve' ? 'adopt-add' : 'adopt-reject-add'
  }
  check(ts.isBinaryExpression(body) && kind(body.operatorToken, 'PlusToken') &&
    ts.isIdentifier(body.left) && body.left.text === param.name.text &&
    ts.isNumericLiteral(body.right) && number(Number(body.right.text)), 'Expected scalar parameter plus integer literal')
  return tagged([adoption ?? 'add', Number(body.right.text)])
}
function thenOperand(arg){
  const own=ts.isPropertyAccessExpression(arg)&&!arg.questionDotToken&&arg.expression.kind===ts.SyntaxKind.ThisKeyword&&arg.name.text==='value'
  check(own||ts.isNumericLiteral(arg),'Expected scalar or owned this.value')
  return own?'this-value':Number(arg.text)
}
function ownedThenCall(stmt, allowed, nestedResolver){
  check(ts.isExpressionStatement(stmt),'Unsupported owned then statement')
  const expr=stmt.expression
  check(ts.isCallExpression(expr)&&!expr.questionDotToken&&!expr.typeArguments&&ts.isIdentifier(expr.expression)&&
    allowed.includes(expr.expression.text)&&expr.arguments.length===1,'Invalid owned then call')
  if(nestedResolver===expr.expression.text&&ts.isObjectLiteralExpression(expr.arguments[0]))
    return ['resolve-nested',lowerOwnedThenableObject(expr.arguments[0],true,false,false,true)]
  return [expr.expression.text,thenOperand(expr.arguments[0])]
}
function ownedThenThrow(stmt){
  check(stmt.expression&&ts.isNumericLiteral(stmt.expression),'Expected scalar owned then throw')
  return ['throw',Number(stmt.expression.text)]
}
function ownedThenMethod(method,nested=false){
  check(!method.modifiers?.length&&!method.asteriskToken&&!method.questionToken&&!method.type&&!method.typeParameters?.length&&
    method.parameters.length===2&&method.body,'Expected ordinary then method')
  const params=method.parameters.map(p=>{
    check(ts.isIdentifier(p.name)&&!p.type&&!p.modifiers?.length&&!p.questionToken&&!p.dotDotDotToken&&!p.initializer,'Invalid private resolver parameter')
    return p.name.text
  })
  check(params[0]!==params[1]&&!params.includes('observe'),'Invalid private resolver scope')
  return method.body.statements.map(stmt=>{
    if(ts.isThrowStatement(stmt))return ownedThenThrow(stmt)
    const [name,arg]=ownedThenCall(stmt,[...params,'observe'],nested?params[0]:undefined)
    return [name==='resolve-nested'?name:name==='observe'?'observe':name===params[0]?'resolve':'reject',arg]
  })
}
function lowerOwnedThenable(initializer,propertyVariants,nested){
  const projection=ts.isPropertyAccessExpression(initializer)&&!initializer.questionDotToken&&initializer.name.text==='value'&&
    ts.isParenthesizedExpression(initializer.expression)
  const awaited=projection?initializer.expression.expression:initializer
  if(!ts.isAwaitExpression(awaited))return null
  const node=awaited.expression
  if(!ts.isCallExpression(node)||!ts.isPropertyAccessExpression(node.expression)||
      !ts.isIdentifier(node.expression.expression)||node.expression.expression.text!=='Promise'||
      node.expression.name.text!=='resolve'||node.arguments.length!==1||!ts.isObjectLiteralExpression(node.arguments[0]))return null
  check(!node.questionDotToken&&!node.expression.questionDotToken&&!node.typeArguments,'Invalid owned thenable resolve')
  return lowerOwnedThenableObject(node.arguments[0],propertyVariants,nested,projection)
}
function lowerOwnedThenableObject(object,propertyVariants,nested,projection,allowOrdinary=false){
  const [data,property,...extra]=object.properties
  check(!extra.length&&data&&property&&ts.isPropertyAssignment(data)&&ts.isIdentifier(data.name)&&data.name.text==='value'&&
    ts.isNumericLiteral(data.initializer)&&property.name&&ts.isIdentifier(property.name)&&property.name.text==='then',
    'Expected own value and then property')
  let slot
  if((!propertyVariants||nested||allowOrdinary)&&ts.isMethodDeclaration(property)&&!projection)slot=ownedThenMethod(property,nested)
  else if(propertyVariants&&ts.isPropertyAssignment(property)&&projection){
    check(ts.isNumericLiteral(property.initializer),'Expected noncallable numeric then')
    slot=['noncallable',Number(property.initializer.text)]
  } else if(propertyVariants&&ts.isGetAccessorDeclaration(property)&&!projection){
    check(!property.modifiers?.length&&!property.type&&property.parameters.length===0&&property.body,'Expected ordinary own then getter')
    const branches=property.body.statements
    slot=['get-then',branches.map((stmt,index)=>{
      if(index!==branches.length-1)return ownedThenCall(stmt,['observe'])
      if(ts.isThrowStatement(stmt))return ownedThenThrow(stmt)
      check(ts.isReturnStatement(stmt)&&stmt.expression&&ts.isFunctionExpression(stmt.expression)&&!stmt.expression.name,
        'Then getter must return a bounded ordinary callable or throw')
      return ['return-method',ownedThenMethod(stmt.expression)]
    })]
  }else check(false,'Invalid owned then property or projection')
  const plan=[Number(data.initializer.text),slot]
  check(validOwnedThenable(plan,propertyVariants,nested),'Invalid owned thenable program')
  return plan
}

function intrinsicChainUsesAdoption(node) {
  for (let i = 0; i < maxIntrinsicReactionStages && ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'then'; i++) {
    if (node.arguments.some(handler => ts.isArrowFunction(handler) && ts.isCallExpression(handler.body))) return true
    node = node.expression.expression
  }
  return false
}
function lowerComputedFinally(arrow){
  check(ts.isArrowFunction(arrow)&&!arrow.modifiers?.length&&!arrow.typeParameters?.length&&!arrow.type&&arrow.parameters.length===0,
    'Expected bounded computed cleanup callback')
  let body=arrow.body,marker=null
  if(ts.isBlock(body)){
    const stmts=body.statements
    check(stmts.length>=1&&stmts.length<=2,'Expected optional cleanup observation and completion')
    if(stmts.length===2){
      const stmt=stmts[0],expr=ts.isExpressionStatement(stmt)?stmt.expression:null
      check(expr&&ts.isCallExpression(expr)&&!expr.questionDotToken&&!expr.typeArguments&&ts.isIdentifier(expr.expression)&&
        expr.expression.text==='observe'&&expr.arguments.length===1&&ts.isNumericLiteral(expr.arguments[0])&&number(Number(expr.arguments[0].text)),
        'Expected one bounded cleanup observation')
      marker=Number(expr.arguments[0].text)
    }
    const last=stmts.at(-1)
    check((ts.isReturnStatement(last)||ts.isThrowStatement(last))&&last.expression,'Expected bounded cleanup completion')
    if(ts.isThrowStatement(last)){
      check(ts.isNumericLiteral(last.expression)&&number(Number(last.expression.text)),'Expected bounded cleanup throw')
      return ['finally',marker,'throw',Number(last.expression.text)]
    }
    body=last.expression
  }
  if(ts.isNumericLiteral(body)&&number(Number(body.text)))return ['finally',marker,'return',Number(body.text)]
  const [fulfilled,scalar]=boundIntrinsic(body)
  return ['finally',marker,fulfilled?'resolve':'reject',scalar]
}
function lowerComputedAsyncReturn(call){
  if(!ts.isCallExpression(call)||!ts.isParenthesizedExpression(call.expression))return null
  const arrow=call.expression.expression
  if(!ts.isArrowFunction(arrow)||arrow.modifiers?.length!==1||arrow.modifiers[0].kind!==ts.SyntaxKind.AsyncKeyword)return null
  check(!call.questionDotToken&&!call.typeArguments&&call.arguments.length===0&&arrow.parameters.length===0&&
    !arrow.type&&!arrow.typeParameters?.length&&ts.isBlock(arrow.body),'Expected private nullary async function')
  const body=arrow.body.statements,last=body.at(-1)
  let returned=last,handler
  if(last&&ts.isTryStatement(last)){
    check(last.tryBlock.statements.length===1&&last.catchClause&&!last.finallyBlock,'Expected a single private async return and catch')
    returned=last.tryBlock.statements[0]
    const catcher=last.catchClause, param=catcher.variableDeclaration
    check(param&&ts.isIdentifier(param.name)&&!param.type&&!param.initializer&&param.name.text!=='observe'&&
      catcher.block.statements.length===2,'Expected one scoped async rejection binding')
    const [mark,recovery]=catcher.block.statements,[,marker]=ownedThenCall(mark,['observe'])
    check(ts.isReturnStatement(recovery)&&recovery.expression&&ts.isBinaryExpression(recovery.expression)&&
      recovery.expression.operatorToken.kind===ts.SyntaxKind.PlusToken&&ts.isIdentifier(recovery.expression.left)&&
      recovery.expression.left.text===param.name.text&&ts.isNumericLiteral(recovery.expression.right),
      'Expected bounded caught scalar plus literal')
    const awaits=ts.isReturnStatement(returned)&&returned.expression&&ts.isAwaitExpression(returned.expression)
    handler=['catch',awaits?'return-await':'return',marker,Number(recovery.expression.right.text)]
  }
  const expression=returned&&ts.isReturnStatement(returned)?returned.expression:null
  const object=expression&&handler?.[1]==='return-await'?expression.expression:expression
  check(object&&ts.isObjectLiteralExpression(object),'Expected an actual returned owned thenable')
  const prefix=body.slice(0,-1).map(stmt=>{
    const [,value]=ownedThenCall(stmt,['observe'])
    return value
  })
  const plan=[prefix,lowerOwnedThenableObject(object,true,false,false,true),...(handler?[handler]:[])]
  check(validOwnedAsyncReturn(plan),'Invalid bounded private async return')
  return plan
}
function boundIntrinsicChain(call, adoption = false, observed=false, cleanup=false, executor=false, asyncReturn=false) {
  const stages = []
  while (ts.isCallExpression(call) && ts.isPropertyAccessExpression(call.expression) &&
    (call.expression.name.text === 'then'||cleanup&&call.expression.name.text==='finally'||asyncReturn&&call.expression.name.text==='catch')) {
    if(call.expression.name.text==='catch'){
      check(stages.length<maxIntrinsicReactionStages&&!call.questionDotToken&&!call.typeArguments&&!call.expression.questionDotToken&&
        call.arguments.length===1,'Expected one private catch callback')
      stages.unshift([null,parseScalarReaction(call.arguments[0],true,false,false,true)])
      call=call.expression.expression
      continue
    }
    if(call.expression.name.text==='finally'){
      check(stages.length<maxIntrinsicReactionStages&&!call.questionDotToken&&!call.typeArguments&&!call.expression.questionDotToken&&
        call.arguments.length===1,'Expected one computed finally callback')
      stages.unshift(lowerComputedFinally(call.arguments[0]))
      call=call.expression.expression
      continue
    }
    check(stages.length < maxIntrinsicReactionStages && !call.questionDotToken && !call.typeArguments &&
      !call.expression.questionDotToken && (call.arguments.length === 1 || call.arguments.length === 2),
    'Invalid bounded awaited binding reaction chain')
    const [fulfilled, rejected = null] = call.arguments.map((arg) => parseScalarReaction(arg, true, adoption, adoption, observed))
    stages.unshift([fulfilled, rejected])
    call = call.expression.expression
  }
  check(observed || (adoption ? isAdoptingScalarChain(stages, true) : isBoundedScalarChain(stages)), 'Expected bounded awaited binding reaction chain')
  const asyncPlan=asyncReturn&&lowerComputedAsyncReturn(call)
  if(asyncPlan)return ['async-return',asyncPlan,stages]
  if(executor&&ts.isNewExpression(call)){
    check(ts.isIdentifier(call.expression)&&call.expression.text==='Promise'&&!call.typeArguments&&
      call.arguments?.length===1&&ts.isArrowFunction(call.arguments[0])&&ts.isBlock(call.arguments[0].body),
      'Expected a bounded intrinsic Promise constructor')
    const body=ownedThenMethod(call.arguments[0])
    check(validOwnedPromiseExecutor(body),'Expected an immediately settling private Promise executor')
    return ['executor',body,stages]
  }
  return [...boundIntrinsic(call), stages]
}
// Local reference-lane adapter for experiments composing already admitted
// reaction recipes. It reuses the AST lowerer above and emits reference
// scheduler ops, not a new linked format, import loader, or receipt input.
export function lowerReferenceIntrinsicBody(source, { adoption = false } = {}) {
  check(typeof source === 'string' && source.length <= 4096 && typeof adoption === 'boolean',
    'Invalid reference intrinsic source')
  const file = ts.createSourceFile('fixture.mjs', source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS)
  check(file.parseDiagnostics.length === 0 && file.statements.length > 0 && file.statements.length <= 8,
    'Invalid reference intrinsic body')
  let awaits = 0
  return file.statements.map(stmt => {
    check(ts.isExpressionStatement(stmt), 'Unsupported reference intrinsic statement')
    const expr = stmt.expression
    if (ts.isAwaitExpression(expr)) {
      check(++awaits === 1, 'Expected at most one reference intrinsic await per module')
      const [fulfilled, seed, stages] = boundIntrinsicChain(expr.expression, adoption)
      return ['promise-chain-await', fulfilled, seed, stages]
    }
    check(ts.isCallExpression(expr) && !expr.questionDotToken && !expr.typeArguments &&
      ts.isIdentifier(expr.expression) && expr.expression.text === 'observe' && expr.arguments.length === 1 &&
      ts.isNumericLiteral(expr.arguments[0]) && number(Number(expr.arguments[0].text)),
    'Unsupported reference intrinsic observation')
    return ['observe', Number(expr.arguments[0].text)]
  })
}
function boundIntrinsic(call, nullOnly = false) {
  const callee = call.expression
  check(ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments &&
    ts.isPropertyAccessExpression(callee) && !callee.questionDotToken &&
    ts.isIdentifier(callee.expression) && callee.expression.text === 'Promise' &&
    ['resolve', 'reject'].includes(callee.name.text) && call.arguments.length === 1 &&
    (nullOnly ? call.arguments[0].kind === ts.SyntaxKind.NullKeyword :
      ts.isNumericLiteral(call.arguments[0]) && number(Number(call.arguments[0].text))),
  'Expected bounded scalar intrinsic for awaited binding')
  return [callee.name.text === 'resolve', nullOnly ? null : Number(call.arguments[0].text)]
}

function isBindingProjectionExpression(expression) {
  return ts.isElementAccessExpression(expression) || ts.isPropertyAccessExpression(expression) ||
    ts.isBinaryExpression(expression)
}

function boundAggregateProjection(source, statusOnly, computed=false, settledComputed=false) {
  const comparison = ts.isBinaryExpression(source)
  if (comparison) {
    check((statusOnly||settledComputed) && source.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken &&
      ts.isStringLiteral(source.right) && source.right.text === 'fulfilled' &&
      ts.isPropertyAccessExpression(source.left) && source.left.name.text === 'status',
    'Expected strict equality with the literal fulfilled status')
    source = source.left
  }
  const field = ts.isPropertyAccessExpression(source)
  check(!field || !source.questionDotToken, 'Optional aggregate result fields are unsupported')
  const element = field ? source.expression : source
  check(ts.isElementAccessExpression(element) && !element.questionDotToken &&
    ts.isParenthesizedExpression(element.expression) && ts.isAwaitExpression(element.expression.expression) &&
    ts.isNumericLiteral(element.argumentExpression) && [0, 1].includes(Number(element.argumentExpression.text)),
    'Expected literal index 0 or 1 on parenthesized intrinsic await')
  const call = element.expression.expression.expression, callee = call.expression
  check(ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments &&
    ts.isPropertyAccessExpression(callee) && !callee.questionDotToken && callee.name.text === (field ? 'allSettled' : 'all') &&
    ts.isIdentifier(callee.expression) && callee.expression.text === 'Promise' &&
    call.arguments.length === 1 && ts.isArrayLiteralExpression(call.arguments[0]) &&
    call.arguments[0].elements.length === 2, computed?'Expected two bounded computed Promise.all inputs':'Expected two pristine settled Promise.all inputs')
  const inputs = call.arguments[0].elements.map((input) => computed?boundIntrinsicChain(input,false,true,settledComputed,settledComputed,settledComputed):boundIntrinsic(input))
  const index = Number(element.argumentExpression.text)
  const selector = field ? [index, source.name.text, ...(comparison ? ['fulfilled'] : [])] : index
  check(computed?(settledComputed?validComputedAggregateProgram('allSettled',inputs,selector):!field&&validComputedAll(inputs)):
    bindingProjectionMode(inputs,selector,statusOnly), 'Selected aggregate outcome field is not admitted')
  return [inputs, selector]
}

function parseComputedAnyCatch(callback){
  check(ts.isArrowFunction(callback)&&!callback.modifiers?.length&&!callback.typeParameters?.length&&!callback.type&&
    callback.parameters.length===1,'Expected owned bounded Promise.any rejection projection')
  const [param]=callback.parameters
  check(ts.isIdentifier(param.name)&&!param.dotDotDotToken&&!param.questionToken&&!param.initializer&&!param.type&&
    !param.modifiers?.length,'Invalid Promise.any rejection binding')
  const field=(node,property)=>ts.isPropertyAccessExpression(node)&&!node.questionDotToken&&ts.isIdentifier(node.expression)&&
    node.expression.text===param.name.text&&node.name.text===property
  const body=callback.body
  if(ts.isBinaryExpression(body)&&body.operatorToken.kind===ts.SyntaxKind.EqualsEqualsEqualsToken&&
      field(body.left,'name')&&ts.isStringLiteral(body.right)&&body.right.text==='AggregateError')return ['catch-is-aggregate-error']
  check(ts.isElementAccessExpression(body)&&!body.questionDotToken&&field(body.expression,'errors')&&
    ts.isNumericLiteral(body.argumentExpression)&&[0,1].includes(Number(body.argumentExpression.text)),
    'Expected owned AggregateError scalar reason or name check')
  return ['catch-reason',Number(body.argumentExpression.text)]
}

function lowerComputedAggregate(initializer){
  if(ts.isAwaitExpression(initializer)){
    let call=initializer.expression,selector=null
    if(ts.isCallExpression(call)&&ts.isPropertyAccessExpression(call.expression)&&call.expression.name.text==='catch'){
      check(!call.questionDotToken&&!call.expression.questionDotToken&&!call.typeArguments&&call.arguments.length===1,
        'Invalid computed any catch')
      selector=parseComputedAnyCatch(call.arguments[0])
      call=call.expression.expression
    }
    const member=call.expression
    check(ts.isCallExpression(call)&&!call.questionDotToken&&!call.typeArguments&&ts.isPropertyAccessExpression(member)&&
      !member.questionDotToken&&ts.isIdentifier(member.expression)&&member.expression.text==='Promise'&&
      ['race','any'].includes(member.name.text)&&call.arguments.length===1&&ts.isArrayLiteralExpression(call.arguments[0])&&
      call.arguments[0].elements.length===2,'Expected two intrinsic computed race or any inputs')
    const mode=member.name.text,inputs=call.arguments[0].elements.map(input=>boundIntrinsicChain(input,false,true,mode==='any',true,mode==='any'))
    check(validComputedAggregateProgram(mode,inputs,selector),'Invalid computed aggregate inputs or catch projection')
    return [inputs,selector,mode]
  }
  return [...boundAggregateProjection(initializer,false,true,true),'allSettled']
}

const callableBinding = (step) => step[2] ?? 'default'
const key = (module, local) => module + ':' + local
const dependencies = (m) => m.requests ?? m.imports.map(([source]) => source)
const kind = (node, k) => node?.kind === ts.SyntaxKind[k]
const id = (node) => { check(ts.isIdentifier(node) && name(node.text)); return node.text }
const exportedName = (s) => s === 'default' || name(s)
function moduleName(node, defaults, quoted = false) {
  if (quoted && kind(node, 'StringLiteral')) {
    check((quoted === 'unicode' ? unicodeExportName : quotedExportName)(node.text), 'Quoted export name outside bounded profile or ill-formed Unicode')
    return node.text
  }
  return defaults && kind(node, 'Identifier') && node.text === 'default' ? 'default' : id(node)
}
function closureNumericTree(node, argument, reply, local, depth = 0) {
  if (depth > 12 || !node) return null
  if (ts.isParenthesizedExpression(node)) return closureNumericTree(node.expression, argument, reply, local, depth + 1)
  if (ts.isNumericLiteral(node) && closureNumber(Number(node.text))) return ['number', Number(node.text)]
  if (ts.isIdentifier(node)) return node.text === argument ? ['read', 'argument'] :
    node.text === reply ? ['read', 'reply'] : node.text === local ? ['read', 'local'] : null
  if (ts.isConditionalExpression(node)) {
    const test = closureNumericTree(node.condition, argument, reply, local, depth + 1)
    const yes = closureNumericTree(node.whenTrue, argument, reply, local, depth + 1)
    const no = closureNumericTree(node.whenFalse, argument, reply, local, depth + 1)
    if (test && yes && no) return ['choose', test, yes, no]
  }
  if (ts.isBinaryExpression(node) &&
      (node.operatorToken.kind === ts.SyntaxKind.PlusToken || node.operatorToken.kind === ts.SyntaxKind.LessThanToken)) {
    const left = closureNumericTree(node.left, argument, reply, local, depth + 1)
    const right = closureNumericTree(node.right, argument, reply, local, depth + 1)
    if (left && right) return [node.operatorToken.kind === ts.SyntaxKind.PlusToken ? 'add' : 'less', left, right]
  }
  return null
}
function boundIntermediateAwait(stmt) {
  const decl = ts.isVariableStatement(stmt) && !stmt.modifiers?.length &&
    (stmt.declarationList.flags & ts.NodeFlags.Const) && stmt.declarationList.declarations.length === 1 &&
    stmt.declarationList.declarations[0]
  const call = decl?.initializer && ts.isAwaitExpression(decl.initializer) && decl.initializer.expression
  return decl && ts.isIdentifier(decl.name) && !decl.type && !decl.exclamationToken &&
    closureArgumentName(decl.name.text) && call && ts.isCallExpression(call) &&
    !call.questionDotToken && !call.typeArguments && ts.isIdentifier(call.expression) &&
    call.expression.text === 'pause' && call.arguments.length === 1 && ts.isNumericLiteral(call.arguments[0]) &&
    Number(call.arguments[0].text) === 1 ? decl.name.text : null
}
function closureIterationPair(statements, argument, capture, result) {
  if (statements.length !== 4 || !argument || !capture || !result) return null
  const [start, loop, wait] = statements
  const named = (node, name) => node && ts.isIdentifier(node) && node.text === name
  const number = (node, n) => node && ts.isNumericLiteral(node) && Number(node.text) === n
  const plus = node => node && ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken
  const bindings = ts.isVariableStatement(start) && !start.modifiers?.length && start.declarationList.flags & ts.NodeFlags.Let &&
    [...start.declarationList.declarations]
  if (![2, 3].includes(bindings?.length) || !bindings.every(d => ts.isIdentifier(d.name) && !d.initializer && !d.type && !d.exclamationToken) ||
      !ts.isForStatement(loop) || !ts.isBlock(loop.statement) || loop.statement.statements.length !== 1) return null
  const slots = bindings.map(d => d.name.text), count = slots.length
  const init = loop.initializer && ts.isVariableDeclarationList(loop.initializer) &&
    !(loop.initializer.flags & (ts.NodeFlags.BlockScoped & ~ts.NodeFlags.Let)) && loop.initializer.declarations.length === 1 && loop.initializer.declarations[0]
  const shared = Boolean(init && !(loop.initializer.flags & ts.NodeFlags.Let))
  const counter = init && ts.isIdentifier(init.name) && init.name.text, test = loop.condition, step = loop.incrementor
  const reply = boundIntermediateAwait(wait), store = loop.statement.statements[0]
  if (![...slots, counter, reply].every(closureArgumentName) || new Set([...slots, counter, reply, argument, capture]).size !== count + 4 ||
      init.type || init.exclamationToken || !number(init.initializer, 0) || !test || !ts.isBinaryExpression(test) ||
      test.operatorToken.kind !== ts.SyntaxKind.LessThanToken || !named(test.left, counter) || !number(test.right, count) ||
      !step || !ts.isPostfixUnaryExpression(step) || step.operator !== ts.SyntaxKind.PlusPlusToken || !named(step.operand, counter)) return null
  const stores = (stmt, target) => {
    const expr = stmt && ts.isExpressionStatement(stmt) && stmt.expression
    const arrow = expr && ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      named(expr.left, target) && expr.right
    return arrow && ts.isArrowFunction(arrow) && !arrow.modifiers?.length && !arrow.parameters.length &&
      !arrow.type && !arrow.typeParameters && named(arrow.body, counter)
  }
  const call = (node, target) => ts.isCallExpression(node) && !node.questionDotToken && !node.typeArguments &&
    node.arguments.length === 0 && named(node.expression, target)
  function assignments(stmt, index) {
    if (index === count - 1) return stores(stmt, slots[index])
    const guard = stmt && ts.isIfStatement(stmt) && stmt.expression
    return guard && ts.isBinaryExpression(guard) && guard.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken &&
      named(guard.left, counter) && number(guard.right, index) && stores(stmt.thenStatement, slots[index]) &&
      assignments(stmt.elseStatement, index + 1)
  }
  function orderedCalls(expr, index) {
    if (index === 0) return call(expr, slots[0])
    return plus(expr) && call(expr.right, slots[index]) && orderedCalls(expr.left, index - 1)
  }
  return assignments(store, 0) && plus(result) && named(result.right, reply) && orderedCalls(result.left, count - 1) ?
    [shared ? 'iteration-shared-call' : count === 2 ? 'iteration-pair-call' : 'iteration-batch-call', argument, reply, counter, ...slots] : null
}
function closureIterationCapture(statements, argument, capture, result) {
  if (statements.length !== 3 || !argument || !capture || !result) return null
  const [start, loop] = statements
  const named = (node, name) => node && ts.isIdentifier(node) && node.text === name
  const number = (node, n) => node && ts.isNumericLiteral(node) && Number(node.text) === n
  const plus = node => node && ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken
  const decl = (stmt, flag) => stmt && ts.isVariableStatement(stmt) && !stmt.modifiers?.length &&
    stmt.declarationList.flags & flag && stmt.declarationList.declarations.length === 1 && stmt.declarationList.declarations[0]
  const binding = decl(start, ts.NodeFlags.Let), total = binding && ts.isIdentifier(binding.name) && binding.name.text
  if (!closureArgumentName(total) || binding.type || binding.exclamationToken || !named(binding.initializer, argument) ||
      !ts.isForStatement(loop) || !ts.isBlock(loop.statement) || loop.statement.statements.length !== 3 ||
      !named(result, total)) return null
  const initial = loop.initializer && ts.isVariableDeclarationList(loop.initializer) &&
    loop.initializer.flags & ts.NodeFlags.Let && loop.initializer.declarations.length === 1 && loop.initializer.declarations[0]
  const counter = initial && ts.isIdentifier(initial.name) && initial.name.text, test = loop.condition, inc = loop.incrementor
  if (!closureArgumentName(counter) || initial.type || initial.exclamationToken || !number(initial.initializer, 0) ||
      !test || !ts.isBinaryExpression(test) || test.operatorToken.kind !== ts.SyntaxKind.LessThanToken ||
      !named(test.left, counter) || !number(test.right, 2) ||
      !inc || !ts.isPostfixUnaryExpression(inc) || inc.operator !== ts.SyntaxKind.PlusPlusToken || !named(inc.operand, counter)) return null
  const [make, wait, update] = loop.statement.statements
  const made = decl(make, ts.NodeFlags.Const), arrow = made?.initializer
  const callable = made && ts.isIdentifier(made.name) && made.name.text, reply = boundIntermediateAwait(wait)
  const write = ts.isExpressionStatement(update) && update.expression
  const rhs = write && ts.isBinaryExpression(write) && write.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    named(write.left, total) && write.right
  const call = plus(rhs) && plus(rhs.left) && named(rhs.left.left, total) && rhs.left.right
  if (!closureArgumentName(callable) || new Set([total, counter, callable, reply, argument, capture]).size !== 6 || !reply ||
      made.type || made.exclamationToken || !arrow || !ts.isArrowFunction(arrow) || arrow.modifiers?.length ||
      arrow.type || arrow.typeParameters || arrow.parameters.length || !named(arrow.body, counter) || !call ||
      !ts.isCallExpression(call) || call.questionDotToken || call.typeArguments || call.arguments.length ||
      !named(call.expression, callable) || !named(rhs.right, reply)) return null
  return ['iteration-retained-call', argument, reply, counter, callable, total]
}
function closureLoopParts(loop, outer = undefined) {
  const target = loop && ts.isLabeledStatement(loop) ? loop.label.text : undefined
  if (target !== undefined) {
    if (!closureArgumentName(target)) return null
    loop = loop.statement
  }
  if (!loop || !ts.isForStatement(loop) || !loop.initializer || !ts.isVariableDeclarationList(loop.initializer) ||
      !(loop.initializer.flags & ts.NodeFlags.Let) || loop.initializer.declarations.length !== 1 ||
      !loop.condition || !ts.isBinaryExpression(loop.condition) ||
      loop.condition.operatorToken.kind !== ts.SyntaxKind.LessThanToken ||
      !loop.incrementor || !ts.isPostfixUnaryExpression(loop.incrementor) ||
      loop.incrementor.operator !== ts.SyntaxKind.PlusPlusToken || !ts.isBlock(loop.statement) ||
      ![1, 2, 3].includes(loop.statement.statements.length)) return null
  const decl = loop.initializer.declarations[0]
  const counter = ts.isIdentifier(decl.name) && !decl.type && !decl.exclamationToken && decl.name.text
  const bound = ts.isNumericLiteral(loop.condition.right) && Number(loop.condition.right.text)
  if (!closureArgumentName(counter) || !decl.initializer || !ts.isNumericLiteral(decl.initializer) ||
      Number(decl.initializer.text) !== 0 || !ts.isIdentifier(loop.condition.left) ||
      loop.condition.left.text !== counter || !ts.isIdentifier(loop.incrementor.operand) ||
      loop.incrementor.operand.text !== counter || ![2, 3].includes(bound)) return null
  const single = loop.statement.statements.length === 1 ? loop.statement.statements[0] : null
  if (!outer && target !== undefined && single && ts.isLabeledStatement(single)) {
    const nested = closureLoopParts(single, { target, bound, counter })
    return nested?.outerControl && nested.counter !== counter && nested.target !== target && nested.bound * bound <= 4 ? nested : null
  }
  const wrapping = single && ts.isTryStatement(single) && !single.catchClause && single.finallyBlock &&
    single.tryBlock.statements.length === (outer ? 4 : 3) && single.finallyBlock.statements.length === 2 ? single : null
  if ((single || target !== undefined) && !wrapping) return null
  const commands = wrapping ? wrapping.tryBlock.statements : loop.statement.statements
  const reply = boundIntermediateAwait(commands[0])
  const cleanup = wrapping && boundIntermediateAwait(wrapping.finallyBlock.statements[0])
  if (wrapping && !cleanup) return null
  let control, outerControl
  if (commands.length === 3 || outer) {
    const guard = commands[1]
    if (!ts.isIfStatement(guard) || guard.elseStatement) return null
    let then = guard.thenStatement
    if (ts.isBlock(then) && then.statements.length === 1) then = then.statements[0]
    if (!(ts.isBreakStatement(then) || ts.isContinueStatement(then)) || then.label?.text !== target) return null
    control = [ts.isBreakStatement(then) ? 'break' : 'continue', guard.expression]
    if (outer) {
      const second = commands[2], exit = ts.isIfStatement(second) && second.thenStatement
      if (target === undefined || control[0] !== 'continue' || !exit || second.elseStatement ||
          !ts.isBreakStatement(exit) || exit.label?.text !== outer.target) return null
      outerControl = { ...outer, guard: second.expression }
    }
  }
  return reply ? { counter, bound, reply, control, ...(target !== undefined ? { target } : {}), ...(outerControl ? { outerControl } : {}), update: commands[commands.length - 1], ...(cleanup ? { cleanup, final: wrapping.finallyBlock.statements[1] } : {}) } : null
}
function closureCleanupParts(stmt) {
  if (!ts.isTryStatement(stmt) || stmt.catchClause || !stmt.finallyBlock ||
      stmt.tryBlock.statements.length !== 2 || stmt.finallyBlock.statements.length !== 2) return null
  const body = boundIntermediateAwait(stmt.tryBlock.statements[0])
  const cleanup = boundIntermediateAwait(stmt.finallyBlock.statements[0])
  return body && cleanup ? { reply: body, cleanup, main: stmt.tryBlock.statements[1], update: stmt.finallyBlock.statements[1] } : null
}
function closureNestedFinally([initial, outer], argument, capture) {
  if (outer.catchClause || !outer.finallyBlock || outer.tryBlock.statements.length !== 1 ||
      outer.finallyBlock.statements.length !== 2 || !ts.isTryStatement(outer.tryBlock.statements[0])) return null
  const inner = closureCleanupReturn([initial, outer.tryBlock.statements[0]], argument, capture)
  if (!inner) return null
  const [awaited, update] = outer.finallyBlock.statements
  const name = boundIntermediateAwait(awaited), local = inner[3]
  if (!name || [argument, capture, local, inner[2], inner[6][1]].includes(name)) return null
  const returns = ts.isReturnStatement(update), expr = ts.isExpressionStatement(update) && update.expression
  const assignment = expr && ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    ts.isIdentifier(expr.left) && expr.left.text === local && expr.right
  if (inner[6][0] === 'finally-throw') return null
  return ['nested-finally-program', ...inner.slice(1, 6),
    [returns ? 'finally-return' : 'finally', name, closureNumericTree(returns ? update.expression : assignment, argument, name, local)], inner[6]]
}
function closureCatchReturn([initial, scope], argument, capture) {
  if (!ts.isTryStatement(scope) || !scope.catchClause || scope.catchClause.block.statements.length !== 2) return null
  const nested = !scope.finallyBlock && scope.tryBlock.statements.length === 1 && ts.isTryStatement(scope.tryBlock.statements[0]) ?
    scope.tryBlock.statements[0] : null
  const protectedScope = nested ?? scope
  if (protectedScope.tryBlock.statements.length !== 2 || nested && (nested.catchClause || !nested.finallyBlock)) return null
  const cleanupScope = protectedScope.finallyBlock
  const [protectedAwait, body] = protectedScope.tryBlock.statements, [catchAwait, returned] = scope.catchClause.block.statements
  const first = boundIntermediateAwait(protectedAwait), second = boundIntermediateAwait(catchAwait)
  const c = scope.catchClause.variableDeclaration
  const caught = c && ts.isIdentifier(c.name) && !c.type && !c.initializer && !c.exclamationToken && c.name.text
  const list = ts.isVariableStatement(initial) && !initial.modifiers?.length && initial.declarationList
  const binding = list && (list.flags & ts.NodeFlags.Let) && list.declarations.length === 1 && list.declarations[0]
  const local = binding && ts.isIdentifier(binding.name) && !binding.type && !binding.exclamationToken && binding.name.text
  if (![local, caught, first, second].every(closureArgumentName) ||
      new Set([local, caught, first, second, argument, capture]).size !== 6 ||
      !(ts.isReturnStatement(body) || ts.isThrowStatement(body)) || !ts.isReturnStatement(returned)) return null
  function caughtSlot(node) {
    if (node?.[0] === 'read' && node[1] === 'local') return ['read', 'caught']
    return Array.isArray(node) ? node.map(caughtSlot) : node
  }
  let tail
  if (cleanupScope) {
    if (cleanupScope.statements.length !== 2) return null
    const [awaited, update] = cleanupScope.statements
    const cleaned = boundIntermediateAwait(awaited), returning = ts.isReturnStatement(update)
    if (!cleaned || [argument, capture, local, first, second, caught].includes(cleaned)) return null
    const assignment = ts.isExpressionStatement(update) && update.expression
    const expression = returning ? update.expression : assignment && ts.isBinaryExpression(assignment) &&
      assignment.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(assignment.left) &&
      assignment.left.text === local && assignment.right
    tail = [returning ? 'finally-return' : 'finally', cleaned, closureNumericTree(expression, argument, cleaned, local)]
  }
  return [nested ? 'nested-handler-program' : tail ? 'catch-finally-program' : 'catch-return-program', argument, first, local,
    [['let', closureNumericTree(binding.initializer, argument, first, local)],
      [ts.isThrowStatement(body) ? 'throw' : 'return', closureNumericTree(body.expression, argument, first, local)]],
    ['read', 'local'], ['catch-return', caught, second, caughtSlot(closureNumericTree(returned.expression, argument, second, caught))], ...(tail ? [tail] : [])]
}
function closureCleanupReturn(statements, argument, capture) {
  const [initial, scope] = statements
  const parts = closureCleanupParts(scope)
  const list = ts.isVariableStatement(initial) && !initial.modifiers?.length && initial.declarationList
  const binding = list && (list.flags & ts.NodeFlags.Let) && list.declarations.length === 1 && list.declarations[0]
  const local = binding && ts.isIdentifier(binding.name) && !binding.type && !binding.exclamationToken && binding.name.text
  if (!parts || !closureArgumentName(local) || [argument, capture, parts.reply, parts.cleanup].includes(local) ||
      [argument, capture].some((name) => name === parts.reply || name === parts.cleanup) || !(ts.isReturnStatement(parts.main) || ts.isThrowStatement(parts.main))) return null
  const cleanupThrow = ts.isThrowStatement(parts.update)
  const cleanupReturn = ts.isReturnStatement(parts.update)
  const assignment = ts.isExpressionStatement(parts.update) && parts.update.expression
  const cleanupExpression = cleanupReturn || cleanupThrow ? parts.update.expression :
    assignment && ts.isBinaryExpression(assignment) && assignment.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    ts.isIdentifier(assignment.left) && assignment.left.text === local && assignment.right
  return ['return-cleanup-program', argument, parts.reply, local,
    [['let', closureNumericTree(binding.initializer, argument, parts.reply, local)],
      [ts.isThrowStatement(parts.main) ? 'throw' : 'return', closureNumericTree(parts.main.expression, argument, parts.reply, local)]],
    ['read', 'local'], [cleanupThrow ? 'finally-throw' : cleanupReturn ? 'finally-return' : 'finally', parts.cleanup,
      closureNumericTree(cleanupExpression, argument, parts.cleanup, local)]]
}
function closureLocalProgram(statements, argument, reply, capture, result, preAwait, staged) {
  const declaration = statements[preAwait ? 0 : 1], control = statements[staged.length ? statements.length - 2 : 2]
  const list = ts.isVariableStatement(declaration) && !declaration.modifiers?.length && declaration.declarationList
  const binding = list && (list.flags & ts.NodeFlags.Let) && list.declarations.length === 1 && list.declarations[0]
  const local = binding && ts.isIdentifier(binding.name) && !binding.type && !binding.exclamationToken && binding.name.text
  if (!closureArgumentName(local) || [argument, reply, capture].includes(local)) return null
  const tree = (node) => closureNumericTree(node, argument, reply, local)
  function assignment(node, lower = tree) {
    if (ts.isBlock(node)) node = node.statements.length === 1 ? node.statements[0] : null
    const expr = node && ts.isExpressionStatement(node) && node.expression
    return expr && ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isIdentifier(expr.left) && expr.left.text === local ? lower(expr.right) : null
  }
  if (statements.length === 3) {
    const cleanup = closureCleanupParts(statements[1])
    if (cleanup) {
      const body = assignment(cleanup.main)
      const tail = assignment(cleanup.update, node => closureNumericTree(node, argument, cleanup.cleanup, local))
      return body && tail && cleanup.cleanup !== capture ? ['cleanup-local-program', argument, reply, local,
        [['let', tree(binding.initializer)], ['set', body]], tree(result), ['finally', cleanup.cleanup, tail]] : null
    }
    const loop = closureLoopParts(statements[1])
    const assigned = loop && assignment(loop.update)
    const cleanupTree = loop?.cleanup && assignment(loop.final, node => closureNumericTree(node, argument, loop.cleanup, local))
    if (loop?.cleanup && (!cleanupTree || loop.cleanup === capture || loop.outerControl?.counter === capture)) return null
    return assigned && loop.counter !== capture ? [cleanupTree ? 'loop-finally-program' : 'loop-local-program', argument, reply, local,
      [['let', tree(binding.initializer)], ['set', assigned]], tree(result), [cleanupTree ? 'repeat-finally' : 'repeat', loop.bound, loop.counter,
        ...(loop.control ? [[loop.control[0], tree(loop.control[1])]] : []), ...(cleanupTree ? [loop.cleanup, cleanupTree, ...(loop.target !== undefined ? [loop.target] : []), ...(loop.outerControl ? [[loop.outerControl.target, loop.outerControl.bound, loop.outerControl.counter, tree(loop.outerControl.guard)]] : [])] : [])]] : null
  }
  if ([4, 5].includes(statements.length) && preAwait && ts.isIfStatement(control) && !control.elseStatement &&
      ts.isBlock(control.thenStatement) && control.thenStatement.statements.length === 2) {
    const [awaited, update] = control.thenStatement.statements
    const second = boundIntermediateAwait(awaited)
    const assign = second && assignment(update, node => closureNumericTree(node, argument, second, local))
    const join = statements.length === 5
    const joined = join && boundIntermediateAwait(statements[3])
    if (assign && second !== capture && (!join || joined && joined !== capture)) {
      return [join ? 'join-branch-local-program' : 'branch-local-program', argument, reply, local,
        [['let', tree(binding.initializer)], ['set', assign]],
        join ? closureNumericTree(result, argument, joined, local) : tree(result),
        ['await-if', tree(control.expression), second], ...(join ? [joined] : [])]
    }
  }
  if (statements.length === 5) return null
  const assigned = ts.isIfStatement(control) ? !control.elseStatement && assignment(control.thenStatement) : assignment(control)
  if (!assigned) return null
  const effect = ts.isIfStatement(control) ? ['if-set', tree(control.expression), assigned] : ['set', assigned]
  const between = staged.map((binding, index) => [binding,
    assignment(statements[2 + index * 2], node => closureNumericTree(node, argument, binding, local))])
  if (between.some(([binding, expression]) => binding === capture || !expression)) return null
  return [staged.length ? 'staged-local-program' : preAwait ? 'suspended-local-program' : 'local-program',
    argument, reply, local, [['let', tree(binding.initializer)], effect], tree(result),
    ...(between.length ? [between.length === 1 ? between[0] : between] : [])]
}
function namespacePath(node, quoted = false) {
  const reversed = []
  while (kind(node, 'PropertyAccessExpression') || quoted && kind(node, 'ElementAccessExpression')) {
    check(!node.questionDotToken && reversed.length < 4, 'Namespace path exceeds bounded depth')
    if (kind(node, 'ElementAccessExpression')) {
      check(kind(node.argumentExpression, 'StringLiteral'), 'Expected literal namespace export name')
      reversed.push(moduleName(node.argumentExpression, true, quoted))
    } else reversed.push(moduleName(node.name, true))
    node = node.expression
  }
  return [id(node), ...reversed.reverse()]
}
function boundedCallTree(node, parameter, enclosing, depth = 0, localNames = new Set(), defaultTuples = new Set(), typedResults = new Map(), restName = null, owned = null) {
  check(depth <= 6, 'Expected bounded expression tree')
  const recurse = n => boundedCallTree(n, parameter, enclosing, depth + 1, localNames, defaultTuples, typedResults, restName, owned)
  if (ts.isParenthesizedExpression(node)) return recurse(node.expression)
  const parameters = Array.isArray(parameter) ? parameter : [parameter]
  if (ts.isIdentifier(node) && parameters.includes(node.text))
    return parameters.length === 1 ? ['argument'] : ['parameter', parameters.indexOf(node.text)]
  const read = owned?.(node, recurse)
  if (read) return read
  const isRest = target => restName && ts.isIdentifier(target) && target.text === restName
  const strictArguments = restName === 'arguments'
  const indexRange = strictArguments ? [0, 1, 2] : [0, 1]
  const prefix = strictArguments ? 'arguments' : 'rest'
  if (ts.isElementAccessExpression(node) && !node.questionDotToken && isRest(node.expression) &&
      ts.isNumericLiteral(node.argumentExpression) && indexRange.includes(Number(node.argumentExpression.text)))
    return [prefix + '-index', Number(node.argumentExpression.text)]
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.InKeyword && isRest(node.right) &&
      ts.isNumericLiteral(node.left) && indexRange.includes(Number(node.left.text)))
    return [prefix + '-has', Number(node.left.text)]
  if (ts.isPropertyAccessExpression(node) && !node.questionDotToken && isRest(node.expression) && node.name.text === 'length')
    return [prefix + '-length']
  if (ts.isIdentifier(node) && localNames.has(node.text)) return ['local', node.text]
  if (ts.isIdentifier(node) && node.text === 'undefined') return ['undefined-global']
  if (ts.isVoidExpression(node) && ts.isNumericLiteral(node.expression) && Number(node.expression.text) === 0) return ['undefined-value']
  if (ts.isBigIntLiteral(node)) {
    const spelling = node.getText()
    const value = spelling.endsWith('n') ? spelling.slice(0, -1) : ''
    check(boundedBigIntDecimal(value), 'Expected bounded canonical decimal BigInt literal')
    return ['bigint', value]
  }
  if (ts.isNumericLiteral(node)) return ['number', value(node)[1]]
  if (ts.isStringLiteral(node)) {
    check(boundedScalarString(node.text), 'Invalid bounded scalar string')
    return ['string', node.text]
  }
  if (node.kind === ts.SyntaxKind.NullKeyword) return ['scalar', null]
  if ([ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword].includes(node.kind)) return ['scalar', node.kind === ts.SyntaxKind.TrueKeyword]
  if (ts.isConditionalExpression(node)) return ['choose', recurse(node.condition), recurse(node.whenTrue), recurse(node.whenFalse)]
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken)
    return ['strict-scalar-equal', recurse(node.left), recurse(node.right)]
  if (ts.isBinaryExpression(node) && [ts.SyntaxKind.PlusToken, ts.SyntaxKind.LessThanToken].includes(node.operatorToken.kind))
    return [node.operatorToken.kind === ts.SyntaxKind.PlusToken ? 'add' : 'less', recurse(node.left), recurse(node.right)]
  if (ts.isCallExpression(node) && !node.questionDotToken && !node.typeArguments && ts.isIdentifier(node.expression) &&
      ![...parameters, enclosing, 'observe', 'pause'].includes(node.expression.text) && !localNames.has(node.expression.text)) {
    if (defaultTuples.has('rest:' + node.expression.text)) {
      check(node.arguments.length >= 1 && node.arguments.length <= 3, 'Expected one to three bounded rest actuals')
      const callee = id(node.expression)
      if (node.arguments.some(ts.isSpreadElement)) {
        const [fixed, spread] = node.arguments
        check(restName && restName !== 'arguments' && node.arguments.length === 2 && ts.isSpreadElement(spread) &&
          ts.isIdentifier(spread.expression) && spread.expression.text === restName && !ts.isSpreadElement(fixed),
        'Expected one fixed actual followed by own lexical rest spread')
        const result = typedResults.get(callee)
        return ['call-spread-rest', callee, recurse(fixed), ...(result ? [result] : [])]
      }
      const actuals = node.arguments.map((actual, index) => index > 0 && ts.isVoidExpression(actual) &&
        ts.isNumericLiteral(actual.expression) && Number(actual.expression.text) === 0 ?
        ['explicit-undefined-argument'] : recurse(actual))
      const result = typedResults.get(callee)
      return ['call-rest', callee, actuals, ...(result ? [result] : [])]
    }
    const first = node.arguments[0]
    if (defaultTuples.has(node.expression.text) && node.arguments.length === 0) return ['call-tuple', id(node.expression), []]
    if (defaultTuples.has(node.expression.text) && first && ts.isVoidExpression(first) &&
        ts.isNumericLiteral(first.expression) && Number(first.expression.text) === 0 && node.arguments.length <= 2) {
      return ['call-tuple', id(node.expression), node.arguments.length === 2 ?
        [['omitted-parameter'], recurse(node.arguments[1])] : []]
    }
    const second = node.arguments[1]
    if (node.arguments.length === 2 && defaultTuples.has(node.expression.text) && ts.isVoidExpression(second) &&
        ts.isNumericLiteral(second.expression) && Number(second.expression.text) === 0)
      return ['call-tuple', id(node.expression), [recurse(node.arguments[0]),
        ...(defaultTuples.has('strict-tuple:' + node.expression.text) ? [['explicit-undefined-argument']] : [])]]
    if (node.arguments.length === 2 || node.arguments.length === 1 && defaultTuples.has(node.expression.text))
      return ['call-tuple', id(node.expression), node.arguments.map(recurse)]
    if (node.arguments.length === 1) {
      const callee = id(node.expression), typed = typedResults.get(callee)
      return typed ? ['typed-call', callee, typed, recurse(node.arguments[0])] : ['call', callee, recurse(node.arguments[0])]
    }

  }
  check(false, 'Expected bounded expression tree')
}
function lowerOrdinaryTree([op, a, b, c, d, e], map) {
  if (op === 'while-count' || op === 'do-while-count') return [op, a, b, lowerOrdinaryTree(c, map)]
  if (op === 'switch-case-scope' || op === 'switch-case-shadow') return [op, a, lowerOrdinaryTree(b, map),
    c.map(([label, rhs, breaks, initializer]) => [Array.isArray(label) ? lowerOrdinaryTree(label, map) : label, lowerOrdinaryTree(rhs, map), breaks,
      ...(initializer ? [lowerOrdinaryTree(initializer, map)] : [])]), d]
  if (['switch-label', 'switch-loop', 'switch-loop-targets'].includes(op)) return [op, a, lowerOrdinaryTree(b, map),
    c.map(([test, rhs, target]) => [test, lowerOrdinaryTree(rhs, map), target]),
    [d[0], lowerOrdinaryTree(d[1], map)]]
  if (op === 'switch-number' || op === 'switch-number-tests') return [op, a, lowerOrdinaryTree(b, map),
    c.map(([label, rhs, breaks]) => [op === 'switch-number-tests' && label !== null ? lowerOrdinaryTree(label, map) : label,
      lowerOrdinaryTree(rhs, map), breaks])]
  if (['local-function-live', 'local-function-capture-tdz', 'local-function-capture-recovery'].includes(op)) return [op, a, b, c, d, e]
  if (op === 'local-function-hoist') return [op, a, b, c, d]
  if (op === 'declaration-observation') return [op, a, b, lowerOrdinaryTree(c, map), lowerOrdinaryTree(d, map)]
  if (op === 'iteration-captures') return [op, a, b, map(c), map(d)]
  if (op === 'loop-suffix') return [op, lowerOrdinaryTree(a, map), b, lowerOrdinaryTree(c, map)]
  if (op === 'for-label' || op === 'for-nested-label') return [op, a, lowerOrdinaryTree(b, map), c, lowerOrdinaryTree(d, map), e]
  if (op === 'for-count') return [op, a, lowerOrdinaryTree(b, map), c, lowerOrdinaryTree(d, map)]
  if (op === 'call') return [op, map(a), lowerOrdinaryTree(b, map)]
  if (op === 'call-spread-rest') return [op, map(a), lowerOrdinaryTree(b, map), ...(c ? [c] : [])]
  if (op === 'typed-call') return [op, map(a), b, lowerOrdinaryTree(c, map)]
  if (op === 'call-tuple' || op === 'call-rest') return [op, map(a), b.map(node => lowerOrdinaryTree(node, map)), ...(c ? [c] : [])]
  if (['let', 'let-mutable', 'let-shadow', 'set', 'catch-number'].includes(op)) return [op, a, lowerOrdinaryTree(b, map), lowerOrdinaryTree(c, map)]
  if (op === 'choose') return [op, lowerOrdinaryTree(a, map), lowerOrdinaryTree(b, map), lowerOrdinaryTree(c, map)]
  if (op === 'observe-value' || op === 'throw-number') return [op, lowerOrdinaryTree(a, map)]
  if (op === 'const-write-error' || op === 'throw-number-at') return [op, a, lowerOrdinaryTree(b, map)]
  if (op === 'add' || op === 'less' || op === 'strict-scalar-equal' || op === 'block' || op === 'catch-tdz' || op === 'catch-const-write' || op === 'catch-parameter-reference' || op === 'finally-return' || op === 'finally-normal' || op === 'parameter-set') return [op, lowerOrdinaryTree(a, map), lowerOrdinaryTree(b, map)]
  return ['argument', 'omitted-parameter', 'undefined-global', 'undefined-value', 'rest-length', 'arguments-length', 'explicit-undefined-argument'].includes(op) ? [op] : [op, a]
}
function boundedCallArgument(call, parameter, enclosing) {
  check(ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments &&
    ts.isIdentifier(call.expression) && ![parameter, enclosing].includes(call.expression.text) && call.arguments.length === 1,
  'Expected named bounded expression callee')
  const arg = call.arguments[0]
  check(ts.isBinaryExpression(arg) && arg.operatorToken.kind === ts.SyntaxKind.PlusToken &&
    ts.isIdentifier(arg.left) && arg.left.text === parameter && ts.isNumericLiteral(arg.right),
  'Expected bounded numeric argument')
  return [id(call.expression), value(arg.right)[1]]
}
function value(node, namespaces = false, dynamic = false, namespaceExports = false, quoted = false, jsonAliases = undefined, boundedCall = false) {
  check(node)
  if (kind(node, 'PropertyAccessExpression') && !node.questionDotToken && kind(node.expression, 'Identifier') &&
      jsonAliases?.has(node.expression.text)) {
    check(node.name.text === 'count', 'JSON imports only expose the bounded count field')
    return ['json-count', node.expression.text]
  }
  if (boundedCall && ts.isCallExpression(node)) {
    if (!node.questionDotToken && !node.typeArguments && ts.isIdentifier(node.expression) &&
        node.arguments.length === 1 && ts.isNumericLiteral(node.arguments[0])) {
      return ['call-recursive', id(node.expression), value(node.arguments[0])[1]]
    }
    check(!node.questionDotToken && !node.typeArguments && node.arguments.length === 0, 'Expected bounded direct nullary call')
    return ts.isIdentifier(node.expression) ? ['call-default', id(node.expression)] :
      ['call-namespace-default', namespacePath(node.expression, quoted)]
  }
  if (namespaceExports && (ts.isPropertyAccessExpression(node) || quoted && ts.isElementAccessExpression(node))) {
    return ['namespace-path', namespacePath(node, quoted)]
  }
  if (boundedCall && ts.isBinaryExpression(node) && kind(node.operatorToken, 'EqualsEqualsEqualsToken') &&
      ts.isIdentifier(node.left) && ts.isIdentifier(node.right)) {
    return ['closure-identical', id(node.left), id(node.right)]
  }
  if (namespaceExports && ts.isBinaryExpression(node) && kind(node.operatorToken, 'EqualsEqualsEqualsToken')) {
    return ['namespace-identical', namespacePath(node.left, quoted), namespacePath(node.right, quoted)]
  }
  if (namespaces && ts.isPropertyAccessExpression(node) && !node.questionDotToken) {
    return ['namespace-get', id(node.expression), moduleName(node.name, true)]
  }
  if (dynamic && ts.isBinaryExpression(node) && kind(node.operatorToken, 'EqualsEqualsEqualsToken')) {
    return [['intrinsic-branches','intrinsic-dag-branches','shared-intrinsic-dag','intrinsic-condensation','eager-deferred-intrinsic'].includes(dynamic) ? 'import-cell-identical' : 'namespace-same', id(node.left), id(node.right)]
  }
  if (namespaces && ts.isBinaryExpression(node) && kind(node.operatorToken, 'InKeyword')) {
    check(ts.isStringLiteral(node.left) && exportedName(node.left.text))
    return ['namespace-has', id(node.right), node.left.text]
  }
  if (ts.isNumericLiteral(node)) {
    check(/^(0|[1-9][0-9]{0,3})$/.test(node.getText()))
    return ['number', Number(node.text)]
  }
  return ['binding', id(node)]
}

const isImportMeta = (node) => kind(node, 'MetaProperty') &&
  node.keywordToken === ts.SyntaxKind.ImportKeyword && node.name.text === 'meta'

function importMetaObservation(node) {
  if (kind(node, 'PropertyAccessExpression') && !node.questionDotToken &&
      isImportMeta(node.expression) && node.name.text === 'url') return ['import-meta-url']
  if (kind(node, 'BinaryExpression') && kind(node.operatorToken, 'EqualsEqualsEqualsToken') &&
      isImportMeta(node.left) && isImportMeta(node.right)) return ['import-meta-same']
  return null
}

function namespaceKeysObservation(node) {
  // Only the audited list projection, not arbitrary Object methods or
  // string callbacks. Output is a delimited view of lowercase export names.
  const join = node?.expression, keysCall = join?.expression, keys = keysCall?.expression
  if (!ts.isCallExpression(node) || node.questionDotToken || node.typeArguments ||
      !kind(join, 'PropertyAccessExpression') || join.questionDotToken || join.name.text !== 'join' ||
      node.arguments.length !== 1 || !ts.isStringLiteral(node.arguments[0]) || node.arguments[0].text !== ',' ||
      !kind(keysCall, 'CallExpression') || keysCall.questionDotToken || keysCall.typeArguments || keysCall.arguments.length !== 1 ||
      !kind(keys, 'PropertyAccessExpression') || keys.questionDotToken || keys.name.text !== 'keys' ||
      !ts.isIdentifier(keys.expression) || keys.expression.text !== 'Object') return null
  return ['namespace-keys', id(keysCall.arguments[0])]
}

function namespaceWriteCatch(stmt) {
  const attempt = stmt.tryBlock.statements[0]?.expression
  const clause = stmt.catchClause, binding = clause?.variableDeclaration
  const observer = clause?.block.statements[0]?.expression, comparison = observer?.arguments?.[0]
  check(!stmt.finallyBlock && stmt.tryBlock.statements.length === 1 && kind(attempt, 'BinaryExpression') &&
    kind(attempt.operatorToken, 'EqualsToken') && kind(attempt.left, 'PropertyAccessExpression') &&
    !attempt.left.questionDotToken && kind(attempt.right, 'NumericLiteral') &&
    binding && !binding.type && !binding.initializer && clause.block.statements.length === 1 &&
    kind(observer, 'CallExpression') && !observer.questionDotToken && !observer.typeArguments &&
    kind(observer.expression, 'Identifier') && observer.expression.text === 'observe' && observer.arguments.length === 1 &&
    kind(comparison, 'BinaryExpression') && kind(comparison.operatorToken, 'InstanceOfKeyword') &&
    id(comparison.left) === id(binding.name) && kind(comparison.right, 'Identifier') && comparison.right.text === 'TypeError',
  'Expected bounded caught namespace assignment')
  return ['namespace-write-catch', id(attempt.left.expression), moduleName(attempt.left.name, true),
    value(attempt.right)[1]]
}

function compileIntrinsicScalarProvider(url,source){
  check(path(url)&&typeof source==='string'&&source.length<=4096,'Invalid intrinsic scalar provider source')
  const file=ts.createSourceFile(url,source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS)
  check(!file.parseDiagnostics.length&&file.statements.length<=8,'Invalid bounded intrinsic scalar provider')
  const steps=[],bindings=[]
  for(const stmt of file.statements){
    if(ts.isExpressionStatement(stmt)&&ts.isAwaitExpression(stmt.expression)){
      steps.push(['promise-await',...boundIntrinsic(stmt.expression.expression)])
    }else if(ts.isExpressionStatement(stmt)){
      const call=stmt.expression
      check(ts.isCallExpression(call)&&!call.questionDotToken&&!call.typeArguments&&ts.isIdentifier(call.expression)&&
        call.expression.text==='observe'&&call.arguments.length===1&&ts.isNumericLiteral(call.arguments[0])&&number(Number(call.arguments[0].text)),
        'Expected literal scalar provider observation')
      steps.push(['observe',['number',Number(call.arguments[0].text)]])
    }else{
      check(ts.isVariableStatement(stmt)&&stmt.modifiers?.length===1&&stmt.modifiers[0].kind===ts.SyntaxKind.ExportKeyword&&
        (stmt.declarationList.flags&ts.NodeFlags.BlockScoped)===ts.NodeFlags.Const&&stmt.declarationList.declarations.length===1,
        'Expected exported scalar provider const')
      const decl=stmt.declarationList.declarations[0], n=id(decl.name)
      check(!decl.type&&decl.initializer&&ts.isNumericLiteral(decl.initializer)&&number(Number(decl.initializer.text)),
        'Expected scalar provider literal')
      bindings.push([n,false,true])
      steps.push(['init',n,['number',Number(decl.initializer.text)]])
    }
  }
  return {url,imports:[],bindings,steps,exports:[],requests:[],namespaceImports:[],effectImports:[]}
}

export function compileStaticGraph(sources, entry, { asyncDag = false, reexports = false, namespaces = false, sourceRequests = false, dynamic = false, namespaceExports = false, quotedNamespaceExports = false, namespaceReflection = false, importMeta = false, defaultCallable = false, namespaceCallable = false, namespaceAsync = false, namespaceGraph = false, sourceSites = false, ownedRecords = false } = {}) {
  if (ownedRecords) {
    if(['array-cursor-resume','array-for-of-resume','owned-iterator-resume','owned-async-iterator','owned-async-from-sync','owned-error-catch','owned-mixed-catch','owned-exact-catch','owned-special-catch','owned-ground-catch','owned-record-catch','owned-symbol-catch','owned-union-catch'].includes(ownedRecords)){
      check(![asyncDag,reexports,namespaces,sourceRequests,dynamic,namespaceExports,quotedNamespaceExports,namespaceReflection,importMeta,defaultCallable,namespaceCallable,namespaceAsync,namespaceGraph,sourceSites].some(Boolean),'Separate owned array continuation profile')
      const plan=(ownedRecords==='array-cursor-resume'?compileOwnedArrayContinuation:compileOwnedResumableForOf)(sources,entry,boundIntrinsic,ownedRecords==='owned-async-from-sync'?'async-from-sync':ownedRecords==='owned-async-iterator'?'async':ownedRecords==='owned-iterator-resume',['owned-error-catch','owned-mixed-catch','owned-exact-catch','owned-special-catch','owned-ground-catch','owned-record-catch','owned-symbol-catch','owned-union-catch'].includes(ownedRecords),['owned-mixed-catch','owned-exact-catch','owned-special-catch','owned-ground-catch','owned-record-catch','owned-symbol-catch','owned-union-catch'].includes(ownedRecords),ownedRecords==='owned-union-catch'?'union':ownedRecords==='owned-symbol-catch'?'symbol':ownedRecords==='owned-record-catch'?'record':ownedRecords==='owned-ground-catch'?'ground':ownedRecords==='owned-special-catch'?'special':ownedRecords==='owned-exact-catch')
      link(plan)
      return plan
    }
    check((ownedRecords === true || ownedRecords === 'aliases' || ownedRecords === 'nested' || ownedRecords === 'callable' || ownedRecords === 'ordinary' || ownedRecords === 'method' || ownedRecords === 'reference-arguments' || ownedRecords === 'prototype' || ownedRecords === 'accessor' || ownedRecords === 'setter' || ownedRecords === 'compound' || ownedRecords === 'class' || ownedRecords === 'class-array-composition' || ownedRecords === 'class-array-local-composition' || ownedRecords === 'class-array-intrinsic-composition' || ownedRecords === 'class-array-owned-resume' || ownedRecords === 'class-array-imported-constructor' || ownedRecords === 'derived-class' || ownedRecords === 'super-method' || ownedRecords === 'private-class' || ownedRecords === 'derived-private' || ownedRecords === 'property-key' || ownedRecords === 'own-keys' || ownedRecords === 'descriptor' || ownedRecords === 'integrity' || ownedRecords === 'array-exotic' || ownedRecords === 'array-spread' || ownedRecords === 'array-spread-defaults' || ownedRecords === 'array-binding' || ownedRecords === 'array-for-of' || ownedRecords === 'owned-iterator' || ownedRecords === 'owned-generator-iterator' || ownedRecords === 'owned-generator-direct' || ownedRecords === 'owned-async-generator' || ownedRecords === 'owned-async-generator-completion' || ownedRecords === 'owned-async-generator-direct' || ownedRecords === 'owned-async-generator-queue') && !asyncDag && !reexports && !namespaces && !sourceRequests && !dynamic && !namespaceExports &&
      !quotedNamespaceExports && !namespaceReflection && !importMeta && !defaultCallable && !namespaceCallable && !namespaceAsync &&
      !namespaceGraph && !sourceSites, 'Owned records use a separate bounded module profile')
    check(!['owned-async-generator','owned-async-generator-completion','owned-async-generator-direct','owned-async-generator-queue'].includes(ownedRecords) || Object.keys(sources).length===1, 'Expected one intrinsic async-generator module')
    const lowerOrdinary=(node,params,fn,property)=>boundedCallTree(node,params,fn,0,new Set(),new Set(),new Map(),null,property)
    let plan
    const importedConstructor=ownedRecords==='class-array-imported-constructor'
    if(importedConstructor||ownedRecords==='class-array-intrinsic-composition'){
      const entries=Object.entries(sources)
      check(entries.length===2&&entries.some(([url])=>url===entry),'Expected one owned consumer and intrinsic provider')
      plan={format:importedConstructor?ownedImportedConstructorGraphFormat:ownedIntrinsicClassArrayCompositionGraphFormat,entry,modules:entries.map(([url,source])=>url===entry?
        compileOwnedRecordGraph({[url]:source},url,importedConstructor?ownedRecords:'class-array-local-composition',lowerOrdinary).modules[0]:
        compileIntrinsicScalarProvider(url,source))}
    }else plan=compileOwnedRecordGraph(sources,entry,ownedRecords,lowerOrdinary,ownedRecords==='class-array-owned-resume'?boundIntrinsic:null)
    link(plan)
    return plan
  }
  check(typeof sourceSites === 'boolean' && (!sourceSites || namespaceGraph), 'Source sites require a namespace graph')
  check(typeof namespaceGraph === 'boolean' && (!namespaceGraph || !namespaceAsync), 'Invalid general namespace graph selection')
  const scheduledNamespaces = namespaceAsync || namespaceGraph
  const competingSiblings = asyncDag === 'intrinsic-competing-siblings-dag'
  const intrinsicCondensation = asyncDag === 'intrinsic-condensation'
  const ownedThenProperty=asyncDag==='owned-then-property-dag'
  const ownedNestedThenable=asyncDag==='owned-nested-thenable-dag'
  const ownedThenable=ownedNestedThenable||ownedThenProperty||asyncDag==='owned-thenable-dag'
  const computedAggregate=asyncDag==='computed-aggregate-dag'
  const computedAll=asyncDag==='computed-all-dag'
  const intrinsicDependencyDag = computedAggregate || computedAll || ownedThenable || intrinsicCondensation || asyncDag === 'intrinsic-dependency-dag'
  const intrinsicSiblings = intrinsicDependencyDag || competingSiblings || asyncDag === 'intrinsic-siblings-dag'
  if (intrinsicSiblings) sourceRequests = true
  check(typeof namespaceAsync === 'boolean' && (!scheduledNamespaces ||
    !dynamic && !asyncDag && !namespaceReflection && !importMeta && !quotedNamespaceExports &&
    !namespaceExports && !defaultCallable && !namespaceCallable), 'Invalid namespace async composition')
  if (scheduledNamespaces) {
    asyncDag = 'queued'
    quotedNamespaceExports = namespaceGraph ? 'unicode' : true
  }
  check(typeof namespaceCallable === 'boolean' && (!namespaceCallable ||
    !dynamic && !asyncDag && !namespaceReflection && !importMeta && !quotedNamespaceExports &&
    !namespaceExports && !defaultCallable), 'Invalid namespace callable composition')
  if (namespaceCallable) {
    quotedNamespaceExports = true
    defaultCallable = true
  }
  check(typeof quotedNamespaceExports === 'boolean' || quotedNamespaceExports === 'unicode', 'Invalid quoted export profile')
  if (quotedNamespaceExports) namespaceExports = true
  check(typeof namespaceExports === 'boolean' && (!namespaceExports || (!dynamic && (!asyncDag || scheduledNamespaces))), 'Unknown namespace exports profile')
  check(typeof namespaceReflection === 'boolean' && (!namespaceReflection || !dynamic && !asyncDag && !namespaceExports),
    'Invalid synchronous namespace reflection profile')
  check(typeof importMeta === 'boolean' && (!importMeta || !dynamic && !asyncDag && !namespaceExports && !namespaceReflection),
    'Invalid synchronous logical import.meta profile')
  check(typeof defaultCallable === 'boolean' && (!defaultCallable ||
    !dynamic && !asyncDag && (!namespaceExports || namespaceCallable) && !namespaceReflection && !importMeta), 'Invalid default callable profile')
  if (namespaceGraph) defaultCallable = true
  if (defaultCallable || importMeta || namespaceReflection) sourceRequests = true
  if (namespaceExports) sourceRequests = true
  check((typeof dynamic === 'boolean' || dynamic === 'queued' || dynamic === 'caught' || dynamic === 'joined' || dynamic === 'branches' || dynamic === 'intrinsic-branches' || dynamic === 'intrinsic-dag-branches' || dynamic === 'shared-intrinsic-dag' || dynamic === 'intrinsic-condensation' || dynamic === 'eager-deferred-intrinsic' || dynamic === 'blocked') && (!dynamic || !asyncDag), 'Invalid dynamic profile')
  const sharedIntrinsicDag=dynamic==='shared-intrinsic-dag'
  const deferredCondensation=dynamic==='intrinsic-condensation'
  const eagerDeferredIntrinsic=dynamic==='eager-deferred-intrinsic'
  const intrinsicDeferredDag=eagerDeferredIntrinsic||deferredCondensation||sharedIntrinsicDag||dynamic==='intrinsic-dag-branches'
  const intrinsicDeferred=intrinsicDeferredDag||dynamic==='intrinsic-branches'
  if (dynamic) sourceRequests = true
  check(typeof sourceRequests === 'boolean' && (!sourceRequests || !asyncDag || scheduledNamespaces || intrinsicSiblings), 'Explicit source requests require synchronous profile')
  if (sourceRequests) namespaces = true
  check(typeof namespaces === 'boolean' && (!namespaces || !asyncDag || asyncDag === 'queued' || asyncDag === 'paired-cycle' || asyncDag === 'ring-cycle' || asyncDag === 'chord-cycle' || asyncDag === 'parallel-chord-cycle' || asyncDag === 'two-chord-cycle' || asyncDag === 'figure-eight-cycle' || asyncDag === 'closed-scc' || asyncDag === 'async-open-scc' || asyncDag === 'async-open-two-scc' || asyncDag === 'async-open-sibling-scc' || asyncDag === 'async-open-dag-scc' || asyncDag === 'async-open-dependent-scc' || asyncDag === 'intrinsic-promise-scc' || asyncDag === 'intrinsic-bind-scc' || asyncDag === 'intrinsic-bind-null-scc' || asyncDag === 'intrinsic-bind-chain-scc' || asyncDag === 'intrinsic-bind-adoption-scc' || asyncDag === 'intrinsic-bind-projection-scc' || asyncDag === 'intrinsic-bind-status-scc' || asyncDag === 'intrinsic-then-scc' || asyncDag === 'intrinsic-branch-scc' || asyncDag === 'intrinsic-chain-scc' || asyncDag === 'intrinsic-bounded-chain-scc' || asyncDag === 'intrinsic-adoption-scc' || asyncDag === 'intrinsic-adoption-outcome-scc' || intrinsicSiblings || asyncDag === 'intrinsic-finally-scc' || asyncDag === 'intrinsic-all-scc' || asyncDag === 'intrinsic-race-scc' || asyncDag === 'intrinsic-all-settled-scc' || asyncDag === 'intrinsic-any-scc' || asyncDag === 'fixture-pending-race-scc' || asyncDag === 'fixture-pending-any-scc' || asyncDag === 'fixture-pending-all-scc' || asyncDag === 'fixture-pending-all-settled-scc' || asyncDag === 'fixture-pending-bounded-scc' || asyncDag === 'fixture-pending-sequence-scc' || asyncDag === 'fixture-pending-groups-scc' || asyncDag === 'fixture-pending-overlap-rejection-scc'), 'Unknown namespace profile')
  if (namespaces) reexports = true
  check(typeof reexports === 'boolean' && (!reexports || !asyncDag || namespaces), 'Async re-exports require the queued namespace profile')
  const allEntries = Object.entries(sources)
  const jsonModules = namespaceGraph ? allEntries.filter(([id]) => jsonModuleId(id)).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0) : []
  const entries = namespaceGraph ? allEntries.filter(([id]) => !jsonModuleId(id)) : allEntries
  const jsonImports = [], reportedSourceSites = []
  check(asyncDag === false || asyncDag === true || asyncDag === 'queued' || ((asyncDag === 'paired-cycle' || asyncDag === 'ring-cycle' || asyncDag === 'chord-cycle' || asyncDag === 'parallel-chord-cycle' || asyncDag === 'two-chord-cycle' || asyncDag === 'figure-eight-cycle' || asyncDag === 'closed-scc' || asyncDag === 'async-open-scc' || asyncDag === 'async-open-two-scc' || asyncDag === 'async-open-sibling-scc' || asyncDag === 'async-open-dag-scc' || asyncDag === 'async-open-dependent-scc' || asyncDag === 'intrinsic-promise-scc' || asyncDag === 'intrinsic-bind-scc' || asyncDag === 'intrinsic-bind-null-scc' || asyncDag === 'intrinsic-bind-chain-scc' || asyncDag === 'intrinsic-bind-adoption-scc' || asyncDag === 'intrinsic-bind-projection-scc' || asyncDag === 'intrinsic-bind-status-scc' || asyncDag === 'intrinsic-then-scc' || asyncDag === 'intrinsic-branch-scc' || asyncDag === 'intrinsic-chain-scc' || asyncDag === 'intrinsic-bounded-chain-scc' || asyncDag === 'intrinsic-adoption-scc' || asyncDag === 'intrinsic-adoption-outcome-scc' || intrinsicSiblings || asyncDag === 'intrinsic-finally-scc' || asyncDag === 'intrinsic-all-scc' || asyncDag === 'intrinsic-race-scc' || asyncDag === 'intrinsic-all-settled-scc' || asyncDag === 'intrinsic-any-scc' || asyncDag === 'fixture-pending-race-scc' || asyncDag === 'fixture-pending-any-scc' || asyncDag === 'fixture-pending-all-scc' || asyncDag === 'fixture-pending-all-settled-scc' || asyncDag === 'fixture-pending-bounded-scc' || asyncDag === 'fixture-pending-sequence-scc' || asyncDag === 'fixture-pending-groups-scc' || asyncDag === 'fixture-pending-overlap-rejection-scc') && namespaces), 'Unknown async profile')
  check(entries.length > 0 && entries.length <= 16 && path(entry), 'Invalid module graph')
  const modules = entries.map(([url, source]) => {
    check(path(url) && typeof source === 'string' && source.length <= 4096, 'Invalid module source')
    const file = ts.createSourceFile(url, source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS)
    check(!file.parseDiagnostics.length && file.statements.length <= 64)
    const imports = [], bindings = [], steps = [], exports = [], requests = [], namespaceImports = [], effectImports = []
    const jsonAliases = new Set(), factories = new Set(), defaultTuples = new Set(), typedResults = new Map()
    const coordinates = (stmt, statement) => ({ module: url, statement, start: stmt.getStart(file), end: stmt.end })
    if (namespaceGraph) for (const [statement, stmt] of file.statements.entries()) {
      if (!ts.isImportDeclaration(stmt) || !kind(stmt.moduleSpecifier, 'StringLiteral') || !jsonModuleId(stmt.moduleSpecifier.text)) continue
      const clause = stmt.importClause
      check(hasExactJsonAttribute(stmt) && clause?.name && !clause.isTypeOnly && !clause.namedBindings,
        'JSON namespace dependency requires a default import with exactly type json')
      const alias = id(clause.name)
      check(!jsonAliases.has(alias), 'Duplicate owned JSON binding')
      jsonAliases.add(alias)
      if (sourceSites) reportedSourceSites.push({ ...coordinates(stmt, statement), kind: 'json-import', importIndex: jsonImports.length })
      jsonImports.push([url, stmt.moduleSpecifier.text, 'json', alias])
    }
    const request = (url) => { if (!requests.includes(url)) requests.push(url) }
    for (const [statement, stmt] of file.statements.entries()) {
      const emit = (op) => {
        if (sourceSites) {
          const operand = op[0] === 'observe' ? op[1] : op[2]
          const kind = op[0] === 'async-closure-write' ? 'async-closure-call' : op[0] === 'pause' ? 'await' : operand?.[0] === 'json-count' ? 'json-read' :
            op[0] === 'write-default-callable' ? 'callable-write' :
            op[0] === 'eval-default-callable' && Array.isArray(op[1]) ?
              ({ capture: 'callable-capture', 'factory-create': 'factory-create', 'factory-call': 'factory-call', 'closure-choice': 'closure-choice', 'bounded-recursion': 'bounded-recursion', 'bounded-ordinary-leaf': 'ordinary-callable', 'bounded-ordinary-caller': 'ordinary-callable', 'bounded-ordinary-pair': 'ordinary-callable', 'bounded-ordinary-choice': 'ordinary-callable', 'bounded-ordinary-expression': 'ordinary-callable' })[op[1][0]] :
            ['call-default', 'call-namespace-default', 'call-recursive'].includes(operand?.[0]) ? 'callable-call' : null
          if (kind) reportedSourceSites.push({ ...coordinates(stmt, statement), kind, instruction: steps.length })
        }
        steps.push(op)
      }
      if (ts.isImportDeclaration(stmt)) {
        const c = stmt.importClause
        if (namespaceGraph && kind(stmt.moduleSpecifier, 'StringLiteral') && jsonModuleId(stmt.moduleSpecifier.text)) continue
        check(!stmt.attributes && kind(stmt.moduleSpecifier, 'StringLiteral') && path(stmt.moduleSpecifier.text) &&
          !c?.isTypeOnly && (c || sourceRequests))
        const dep = stmt.moduleSpecifier.text
        request(dep)
        if (!c) {
          effectImports.push(dep)
          continue
        }
        if (c.name) {
          check(namespaces)
          imports.push([dep, 'default', id(c.name)])
        }
        if (kind(c.namedBindings, 'NamespaceImport')) {
          check(namespaces)
          namespaceImports.push([dep, id(c.namedBindings.name)])
        } else if (c.namedBindings) {
          check(kind(c.namedBindings, 'NamedImports') && (sourceRequests || c.namedBindings.elements.length))
          if (!c.namedBindings.elements.length && !c.name) effectImports.push(dep)
          for (const e of c.namedBindings.elements) {
            check(!e.isTypeOnly)
            imports.push([dep, moduleName(e.propertyName ?? e.name, namespaces, quotedNamespaceExports), id(e.name)])
          }
        } else check(c.name)
      } else if (defaultCallable && ts.isFunctionDeclaration(stmt)) {
        check(!stmt.asteriskToken && !stmt.type && !stmt.typeParameters &&
          stmt.parameters.length === 0 && stmt.modifiers?.length === 2 &&
          stmt.modifiers[0].kind === ts.SyntaxKind.ExportKeyword && stmt.modifiers[1].kind === ts.SyntaxKind.DefaultKeyword &&
          stmt.body?.statements.length === 1 && ts.isReturnStatement(stmt.body.statements[0]) &&
          kind(stmt.body.statements[0].expression, 'NumericLiteral'), 'Expected bounded default function')
        const literal = value(stmt.body.statements[0].expression)[1]
        if (stmt.name) {
          const localName = id(stmt.name)
          bindings.push([localName, true, false])
          exports.push(['local', 'default', localName])
          emit(['hoist-default-callable', literal, localName])
        } else {
          bindings.push(['default', false, true])
          emit(['hoist-default-callable', literal])
        }
      } else if (namespaces && ts.isExportAssignment(stmt)) {
        check(!stmt.isExportEquals)
        bindings.push(['default', false, true])
        if (defaultCallable && ts.isArrowFunction(stmt.expression)) {
          const arrow = stmt.expression
          check(!arrow.modifiers?.length && !arrow.type && !arrow.typeParameters && arrow.parameters.length === 0 &&
            (kind(arrow.body, 'NumericLiteral') || namespaceGraph && ts.isIdentifier(arrow.body)), 'Expected bounded default arrow expression')
          emit(['eval-default-callable', ts.isIdentifier(arrow.body) ? ['capture', id(arrow.body)] : value(arrow.body)[1]])
        } else emit(['init', 'default', value(stmt.expression, namespaces, dynamic, namespaceExports, quotedNamespaceExports, jsonAliases, namespaceGraph)])
      } else if (reexports && ts.isExportDeclaration(stmt)) {
        check(!stmt.attributes && !stmt.isTypeOnly)
        const dep = stmt.moduleSpecifier
        if (dep) {
          check(kind(dep, 'StringLiteral') && path(dep.text))
          request(dep.text)
        }
        const clause = stmt.exportClause
        if (!clause) {
          check(dep)
          exports.push(['star', dep.text])
        } else if (namespaceExports && dep && kind(clause, 'NamespaceExport')) {
          exports.push(['namespace', moduleName(clause.name, true, quotedNamespaceExports), dep.text])
        } else {
          check(kind(clause, 'NamedExports') && (sourceRequests || clause.elements.length))
          if (!clause.elements.length && dep) effectImports.push(dep.text)
          for (const e of clause.elements) {
            check(!e.isTypeOnly)
            const original = dep ? moduleName(e.propertyName ?? e.name, namespaces, quotedNamespaceExports) : id(e.propertyName ?? e.name)
            const exposed = moduleName(e.name, namespaces, quotedNamespaceExports)
            exports.push(dep ? ['indirect', exposed, dep.text, original] : ['local', exposed, original])
          }
        }
      } else if (ts.isVariableStatement(stmt)) {
        const d = stmt.declarationList
        const lexical = d.flags & ts.NodeFlags.BlockScoped
        check(lexical === ts.NodeFlags.Let || lexical === ts.NodeFlags.Const)
        const modifiers = stmt.modifiers ?? []
        check(modifiers.length === 0 || (modifiers.length === 1 && kind(modifiers[0], 'ExportKeyword')))
        for (const item of d.declarations) {
          check(!item.type && !item.exclamationToken && item.initializer)
          if (dynamic === 'joined' && ts.isArrayBindingPattern(item.name)) {
            const awaited = item.initializer
            const call = ts.isAwaitExpression(awaited) && awaited.expression
            check(url === entry && lexical === ts.NodeFlags.Const && !modifiers.length && item.name.elements.length === 2 &&
              item.name.elements.every((part) => ts.isBindingElement(part) && !part.dotDotDotToken && !part.initializer && !part.propertyName) &&
              call && ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments &&
              ts.isPropertyAccessExpression(call.expression) && !call.expression.questionDotToken &&
              ts.isIdentifier(call.expression.expression) && call.expression.expression.text === 'Promise' &&
              call.expression.name.text === 'all' && call.arguments.length === 1 &&
              ts.isArrayLiteralExpression(call.arguments[0]) && call.arguments[0].elements.length === 2,
            'Expected two joined import bindings')
            const aliases = item.name.elements.map((part) => id(part.name))
            const targets = call.arguments[0].elements.map((caught) => {
              const fn = ts.isCallExpression(caught) && caught.expression
              const cb = fn && caught.arguments[0]
              check(fn && ts.isPropertyAccessExpression(fn) && !fn.questionDotToken && !caught.questionDotToken && !caught.typeArguments &&
                fn.name.text === 'catch' && caught.arguments.length === 1 && ts.isArrowFunction(cb) &&
                !cb.modifiers?.length && !cb.typeParameters && !cb.type && cb.parameters.length === 1 &&
                ts.isIdentifier(cb.parameters[0].name) && !cb.parameters[0].initializer && !cb.parameters[0].type &&
                !cb.parameters[0].dotDotDotToken && !cb.parameters[0].questionToken &&
                ts.isIdentifier(cb.body) && cb.body.text === cb.parameters[0].name.text, 'Expected identity-only joined import catch')
              const literal = fn.expression
              check(ts.isCallExpression(literal) && !literal.questionDotToken && !literal.typeArguments &&
                kind(literal.expression, 'ImportKeyword') && literal.arguments.length === 1 &&
                ts.isStringLiteral(literal.arguments[0]) && path(literal.arguments[0].text), 'Expected literal joined bundle import')
              return literal.arguments[0].text
            })
            check(targets[0] === targets[1], 'Joined imports require the same bundle target')
            emit(['dynamic-import-join', aliases, targets[0]])
            continue
          }
          const n = id(item.name)
          const initializer = item.initializer
          const callee = initializer.expression
          if ((asyncDag === 'fixture-pending-groups-scc' || asyncDag === 'fixture-pending-overlap-rejection-scc') && ts.isCallExpression(initializer) &&
            ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === 'Promise') {
            check(lexical === ts.NodeFlags.Const && !modifiers.length && !initializer.questionDotToken && !initializer.typeArguments &&
              !callee.questionDotToken && settledAggregateOpcode(callee.name.text) && initializer.arguments.length === 1 &&
              ts.isArrayLiteralExpression(initializer.arguments[0]) && initializer.arguments[0].elements.length === 2,
              'Expected a local const pending group declaration')
            check(initializer.arguments[0].elements.every((node, index) => ts.isCallExpression(node) &&
              !node.questionDotToken && !node.typeArguments && ts.isIdentifier(node.expression) &&
              node.expression.text === 'pending' && node.arguments.length === 1 &&
              ts.isNumericLiteral(node.arguments[0]) && Number(node.arguments[0].text) === index),
              'Expected indexed pending group markers')
            emit(['pending-group-open', n, callee.name.text, 2])
          } else if(computedAggregate&&(ts.isAwaitExpression(initializer)||isBindingProjectionExpression(initializer))){
            const [inputs,selector,mode]=lowerComputedAggregate(initializer)
            bindings.push([n,lexical===ts.NodeFlags.Let,modifiers.length!==0])
            emit(['promise-computed-aggregate-bind',n,inputs,selector,mode])
          } else if(computedAll&&ts.isElementAccessExpression(initializer)){
            const [inputs,index]=boundAggregateProjection(initializer,false,true)
            bindings.push([n,lexical===ts.NodeFlags.Let,modifiers.length!==0])
            emit(['promise-computed-all-bind',n,inputs,index])
          } else if(ownedThenable&&(ts.isAwaitExpression(initializer)||ts.isPropertyAccessExpression(initializer))){
            const plan=lowerOwnedThenable(initializer,ownedThenProperty,ownedNestedThenable)
            check(plan,'Expected bounded owned thenable initializer')
            bindings.push([n,lexical===ts.NodeFlags.Let,modifiers.length!==0])
            emit(['promise-owned-thenable-await',n,plan])
          } else if (['intrinsic-bind-projection-scc', 'intrinsic-bind-status-scc'].includes(asyncDag) && isBindingProjectionExpression(initializer)) {
            check(lexical === ts.NodeFlags.Let && modifiers.length === 1, 'Expected exported let projected await initializer')
            bindings.push([n, true, true])
            emit(['promise-bind-projection-await', 'init', n, ...boundAggregateProjection(initializer, asyncDag === 'intrinsic-bind-status-scc')])
          } else if ((asyncDag === 'intrinsic-bind-null-scc' || asyncDag === 'intrinsic-bind-scc' || asyncDag === 'intrinsic-bind-chain-scc' || asyncDag === 'intrinsic-bind-adoption-scc' ) && ts.isAwaitExpression(initializer)) {
            check(lexical === ts.NodeFlags.Let && modifiers.length === 1, 'Expected exported let await initializer')
            bindings.push([n, true, true])
            emit(!['intrinsic-bind-scc', 'intrinsic-bind-null-scc'].includes(asyncDag) ? ['promise-bind-chain-await', 'init', n, ...boundIntrinsicChain(initializer.expression, asyncDag === 'intrinsic-bind-adoption-scc')] :
              ['promise-bind-await', 'init', n, ...boundIntrinsic(initializer.expression, asyncDag === 'intrinsic-bind-null-scc')])
          } else if (dynamic && dynamic !== 'joined' && ts.isAwaitExpression(initializer)) {
            let call = initializer.expression
            if (dynamic === 'caught' || dynamic === 'branches' || intrinsicDeferred) {
              const catcher = call.expression, callback = call.arguments?.[0]
              check(ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments &&
                ts.isPropertyAccessExpression(catcher) && !catcher.questionDotToken && catcher.name.text === 'catch' &&
                call.arguments.length === 1 && ts.isArrowFunction(callback) && !callback.modifiers?.length &&
                !callback.typeParameters && !callback.type && callback.parameters.length === 1 &&
                ts.isIdentifier(callback.parameters[0].name) && !callback.parameters[0].dotDotDotToken &&
                !callback.parameters[0].type && !callback.parameters[0].questionToken && !callback.parameters[0].initializer &&
                ts.isIdentifier(callback.body) && callback.body.text === callback.parameters[0].name.text,
              'Expected an identity-only import catch')
              call = catcher.expression
            }
            check((intrinsicDeferred || (dynamic === 'branches' ? url !== entry : url === entry)) &&
              lexical === ts.NodeFlags.Const && (intrinsicDeferred || !modifiers.length) &&
              ts.isCallExpression(call) && kind(call.expression, 'ImportKeyword') &&
              !call.questionDotToken && !call.typeArguments && call.arguments.length === 1 &&
              ts.isStringLiteral(call.arguments[0]) && path(call.arguments[0].text), 'Expected entry-local literal bundle import')
            if (intrinsicDeferred) {
              bindings.push([n,false,modifiers.length!==0])
              emit(['dynamic-import-catch-bound',n,call.arguments[0].text])
            } else emit([dynamic === 'caught' || dynamic === 'branches' ? 'dynamic-import-catch' : 'dynamic-import', n, call.arguments[0].text])
          } else {
            if (namespaceGraph && lexical === ts.NodeFlags.Const && ts.isFunctionExpression(initializer) &&
                initializer.parameters.length === 1 && initializer.name?.text === n) {
              const [formal] = initializer.parameters, [first, second, final] = initializer.body.statements
              const assignment = first && ts.isExpressionStatement(first) && first.expression
              const observe = second && ts.isExpressionStatement(second) && second.expression
              check(!initializer.asteriskToken && !initializer.modifiers?.length && !initializer.type && !initializer.typeParameters &&
                ts.isIdentifier(formal.name) && closureArgumentName(formal.name.text) && formal.name.text !== n &&
                !formal.dotDotDotToken && !formal.type && !formal.questionToken && !formal.initializer && !formal.modifiers?.length &&
                initializer.body.statements.length === 3 && assignment && ts.isBinaryExpression(assignment) &&
                assignment.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(assignment.left) &&
                assignment.left.text === formal.name.text && observe && ts.isCallExpression(observe) &&
                !observe.questionDotToken && !observe.typeArguments && ts.isIdentifier(observe.expression) &&
                observe.expression.text === 'observe' && observe.arguments.length === 1 &&
                final && ts.isReturnStatement(final) && final.expression, 'Expected bounded strict arguments parameter mutation')
              const lower = expr => boundedCallTree(expr, formal.name.text, n, 0, new Set(['arguments']),
                defaultTuples, typedResults, 'arguments')
              const tree = ['parameter-set', lower(assignment.right),
                ['block', ['observe-value', lower(observe.arguments[0])], lower(final.expression)]]
              const descriptor = ['bounded-ordinary-expression', tree, 'strict-arguments-number']
              check(isBoundedExpressionBody(descriptor), 'Expected a bounded strict arguments scalar result')
              defaultTuples.add('rest:' + n)
              bindings.push([n, false, modifiers.length !== 0])
              emit(['eval-default-callable', descriptor, n])
              continue
            }
            if (namespaceGraph && lexical === ts.NodeFlags.Const && ts.isArrowFunction(initializer) &&
                initializer.parameters.length === 2 && initializer.parameters[1].dotDotDotToken) {
              const [fixed, rest] = initializer.parameters
              check(!initializer.modifiers?.length && !initializer.type && !initializer.typeParameters &&
                initializer.parameters.every(p => ts.isIdentifier(p.name) && closureArgumentName(p.name.text) &&
                  !p.initializer && !p.type && !p.questionToken && !p.modifiers?.length) &&
                !fixed.dotDotDotToken && new Set([fixed.name.text, rest.name.text, n]).size === 3,
              'Expected one scalar and one bounded rest parameter')
              const lower = expr => boundedCallTree(expr, fixed.name.text, n, 0, new Set([rest.name.text]),
                defaultTuples, typedResults, rest.name.text)
              let tree
              if (ts.isBlock(initializer.body)) {
                const [first, last] = initializer.body.statements
                const call = first && ts.isExpressionStatement(first) && first.expression
                check(initializer.body.statements.length === 2 && call && ts.isCallExpression(call) &&
                  !call.questionDotToken && !call.typeArguments && ts.isIdentifier(call.expression) &&
                  call.expression.text === 'observe' && call.arguments.length === 1 &&
                  ts.isReturnStatement(last) && last.expression, 'Expected bounded rest observation and scalar return')
                tree = ['block', ['observe-value', lower(call.arguments[0])], lower(last.expression)]
              } else tree = lower(initializer.body)
              const descriptor = ['rest-count', 'rest-boolean-result'].map(type => ['bounded-ordinary-expression', tree, type])
                .find(isBoundedExpressionBody)
              check(descriptor, 'Expected bounded rest scalar result')
              if (ordinaryResultType(descriptor) === 'boolean') typedResults.set(n, 'boolean')
              defaultTuples.add('rest:' + n)
              bindings.push([n, false, modifiers.length !== 0])
              emit(['eval-default-callable', descriptor, n])
              continue
            }
            if (namespaceGraph && lexical === ts.NodeFlags.Const && ts.isArrowFunction(initializer) &&
                initializer.parameters.length === 1 && (ts.isBinaryExpression(initializer.body) &&
                  initializer.body.operatorToken.kind === ts.SyntaxKind.LessThanToken ||
                  ts.isConditionalExpression(initializer.body) && [
                    ts.SyntaxKind.NullKeyword, ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.StringLiteral, ts.SyntaxKind.BigIntLiteral,
                  ].some(kind => kind === initializer.body.whenTrue.kind || kind === initializer.body.whenFalse.kind) ||
                  [ts.SyntaxKind.NullKeyword, ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.StringLiteral, ts.SyntaxKind.BigIntLiteral].includes(initializer.body.kind) ||
                  ts.isVoidExpression(initializer.body) || ts.isIdentifier(initializer.body) && initializer.body.text === 'undefined')) {
              const parameter = initializer.parameters[0]
              check(!initializer.modifiers?.length && !initializer.type && !initializer.typeParameters &&
                ts.isIdentifier(parameter.name) && closureArgumentName(parameter.name.text) && parameter.name.text !== n &&
                !parameter.dotDotDotToken && !parameter.initializer && !parameter.type && !parameter.questionToken &&
                !parameter.modifiers?.length, 'Expected a bounded scalar result parameter')
              const tree = boundedCallTree(initializer.body, parameter.name.text, n, 0, new Set(), defaultTuples, typedResults)
              const descriptor = ['boolean-result', 'null-result', 'string-result', 'undefined-result', 'bigint-result'].map(type => ['bounded-ordinary-expression', tree, type])
                .find(isBoundedExpressionBody)
              check(descriptor, 'Expected typed Boolean or null result, or a bounded string')
              typedResults.set(n, ordinaryResultType(descriptor))
              bindings.push([n, false, modifiers.length !== 0])
              emit(['eval-default-callable', descriptor, n])
              continue
            }
            if (namespaceGraph && lexical === ts.NodeFlags.Const &&
                (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer) && !initializer.asteriskToken &&
                  initializer.name?.text === n) && initializer.parameters.length === 2) {
              check(!initializer.modifiers?.length && !initializer.type && !initializer.typeParameters &&
                initializer.parameters.every((p, index) => ts.isIdentifier(p.name) && closureArgumentName(p.name.text) &&
                  !p.dotDotDotToken && !p.type && !p.questionToken && !p.modifiers?.length),
              'Expected two typed scalar parameters')
              const params = initializer.parameters.map(p => p.name.text)
              check(new Set(params).size === 2 && !params.includes(n), 'Expected distinct scalar parameters')
              const [firstDefault, fallback] = initializer.parameters.map(p => p.initializer)
              const named = ts.isFunctionExpression(initializer)
              const lower = (expr, scoped = []) => boundedCallTree(expr, params, n, 0,
                new Set(named ? ['arguments', ...scoped] : scoped), defaultTuples, typedResults, named ? 'arguments' : null)
              let tree
              if (ts.isBlock(initializer.body)) {
                const [first, last] = initializer.body.statements
                if (named && first && ts.isIfStatement(first)) {
                  check(initializer.body.statements.length === 2 && !first.elseStatement &&
                    ts.isReturnStatement(last) && last.expression, 'Expected bounded if return and fallthrough return')
                  const arm = first.thenStatement
                  let selected
                  if (ts.isBlock(arm) && arm.statements.length === 2) {
                    const [statement, terminal] = arm.statements
                    const decl = ts.isVariableStatement(statement) && !statement.modifiers?.length &&
                      statement.declarationList.flags & ts.NodeFlags.Const && statement.declarationList.declarations.length === 1 &&
                      statement.declarationList.declarations[0]
                    check(decl?.initializer && !decl.type && !decl.exclamationToken && ts.isIdentifier(decl.name) &&
                      closureArgumentName(decl.name.text) && ![n, ...params].includes(decl.name.text) &&
                      ts.isReturnStatement(terminal) && terminal.expression, 'Expected bounded branch-local const and return')
                    const local = decl.name.text
                    selected = ['let', local, lower(decl.initializer, [local]), lower(terminal.expression, [local])]
                  } else {
                    const terminal = ts.isBlock(arm) && arm.statements.length === 1 ? arm.statements[0] : arm
                    check(ts.isReturnStatement(terminal) && terminal.expression, 'Expected bounded early return')
                    selected = lower(terminal.expression)
                  }
                  tree = ['choose', lower(first.expression), selected, lower(last.expression)]
                } else {
                  const call = first && ts.isExpressionStatement(first) && first.expression
                  check(initializer.body.statements.length === 2 && call && ts.isCallExpression(call) &&
                    !call.questionDotToken && !call.typeArguments && ts.isIdentifier(call.expression) &&
                    call.expression.text === 'observe' && call.arguments.length === 1 &&
                    ts.isReturnStatement(last) && last.expression, 'Expected a bounded observation and scalar return')
                  tree = ['block', ['observe-value', lower(call.arguments[0])], lower(last.expression)]
                }
              } else tree = lower(initializer.body)
              const hasArguments = node => Array.isArray(node) &&
                (typeof node[0] === 'string' && node[0].startsWith('arguments-') || node.some(hasArguments))
              const strictTuple = named && hasArguments(tree)
              check(!strictTuple || fallback && !firstDefault, 'Expected bounded second default with strict arguments')
              check(!firstDefault || fallback && ts.isIdentifier(firstDefault) && firstDefault.text === params[1],
                'Expected bounded first-parameter TDZ default')
              const defaultNode = fallback ? lower(fallback) : null
              const nullable = !firstDefault && defaultNode?.[0] === 'scalar' && typeof defaultNode[1] === 'boolean'
              const descriptor = ['bounded-ordinary-expression', tree, strictTuple ? 'strict-arguments-tuple' : nullable ? 'nullable-second' : 2,
                ...(defaultNode ? [defaultNode] : []), ...(firstDefault ? [lower(firstDefault)] : [])]
              if (fallback) defaultTuples.add(n)
              if (strictTuple) defaultTuples.add('strict-tuple:' + n)

              check(isBoundedExpressionBody(descriptor), 'Expected bounded tuple callable')
              bindings.push([n, false, modifiers.length !== 0])
              emit(['eval-default-callable', descriptor, n])
              continue
            }
            if (namespaceGraph && lexical === ts.NodeFlags.Const && ts.isArrowFunction(initializer) &&
                initializer.parameters.length === 1 && ts.isBlock(initializer.body) && !initializer.modifiers?.length) {
              const parameter = initializer.parameters[0], [first, last] = initializer.body.statements
              if (first && ts.isThrowStatement(first)) {
                check(initializer.body.statements.length === 1 && first.expression &&
                  !initializer.type && !initializer.typeParameters && ts.isIdentifier(parameter.name) && parameter.name.text !== n &&
                  !parameter.dotDotDotToken && !parameter.initializer && !parameter.type && !parameter.questionToken &&
                  !parameter.modifiers?.length, 'Expected bounded throwing function')
                const descriptor = ['bounded-ordinary-expression', ['throw-number',
                  boundedCallTree(first.expression, parameter.name.text, n, 0, new Set(), defaultTuples, typedResults)]]
                check(isBoundedExpressionBody(descriptor), 'Expected bounded typed throwing function')
                bindings.push([n, false, modifiers.length !== 0])
                emit(['eval-default-callable', descriptor, n])
                continue
              }
              if (first && ts.isVariableStatement(first) && initializer.body.statements.length === 3 &&
                  ts.isBlock(initializer.body.statements[1]) && initializer.body.statements[1].statements.length === 4) {
                const [setup, block, finish] = initializer.body.statements
                const [guard, declare, assign, combine] = block.statements
                const binding = ts.isVariableStatement(declare) && !declare.modifiers?.length &&
                  declare.declarationList.declarations.length === 1 && declare.declarationList.declarations[0]
                const name = binding && ts.isIdentifier(binding.name) && binding.name.text
                const condition = ts.isIfStatement(guard) && guard.expression
                const named = (node, label) => node && ts.isIdentifier(node) && node.text === label
                if (name && !binding.initializer && condition && ts.isBinaryExpression(condition) &&
                    condition.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken &&
                    named(condition.left, name) && named(condition.right, 'undefined')) {
                  const before = !setup.modifiers?.length && setup.declarationList.flags & ts.NodeFlags.Let &&
                    setup.declarationList.declarations.length === 1 && setup.declarationList.declarations[0]
                  const acc = before && ts.isIdentifier(before.name) && before.name.text
                  const flags = declare.declarationList.flags & ts.NodeFlags.BlockScoped
                  const assignment = (stmt, target) => {
                    const expr = stmt && ts.isExpressionStatement(stmt) && stmt.expression
                    return expr && ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
                      named(expr.left, target) && expr.right
                  }
                  const preview = assignment(guard.thenStatement, acc), write = assignment(assign, name), joined = assignment(combine, acc)
                  check(!initializer.type && !initializer.typeParameters && ts.isIdentifier(parameter.name) && !parameter.initializer &&
                    !parameter.dotDotDotToken && !parameter.type && !parameter.questionToken && !parameter.modifiers?.length &&
                    [acc, name].every(closureArgumentName) && !before.type && !before.exclamationToken && !binding.type && !binding.exclamationToken &&
                    new Set([acc, name, parameter.name.text, n, 'undefined']).size === 5 &&
                    (!flags || flags === ts.NodeFlags.Let) && before.initializer &&
                    ts.isNumericLiteral(before.initializer) && Number(before.initializer.text) === 0 && !guard.elseStatement &&
                    preview && write && joined && ts.isBinaryExpression(joined) && joined.operatorToken.kind === ts.SyntaxKind.PlusToken &&
                    named(joined.left, acc) && named(joined.right, name) && ts.isReturnStatement(finish) && named(finish.expression, acc),
                  'Expected bounded declaration observation')
                  const lower = expr => boundedCallTree(expr, parameter.name.text, n, 0, new Set(), defaultTuples, typedResults)
                  const descriptor = ['bounded-ordinary-expression', ['declaration-observation', flags ? 'let' : 'var', name,
                    lower(preview), lower(write)]]
                  check(isBoundedExpressionBody(descriptor), 'Expected typed declaration observation')
                  bindings.push([n, false, modifiers.length !== 0])
                  emit(['eval-default-callable', descriptor, n])
                  continue
                }
              }
              if (first && ts.isVariableStatement(first) && [5, 6].includes(initializer.body.statements.length) &&
                  ts.isFunctionDeclaration(initializer.body.statements.at(-2))) {
                const recovery = initializer.body.statements.length === 6
                const [head, next, update, fn, finish] = recovery ?
                  [first, ...initializer.body.statements.slice(2)] : initializer.body.statements
                const guarded = recovery && initializer.body.statements[1]
                const decl = (stmt, flag) => ts.isVariableStatement(stmt) && !stmt.modifiers?.length &&
                  stmt.declarationList.flags & flag && stmt.declarationList.declarations.length === 1 &&
                  stmt.declarationList.declarations[0]
                const captureBeforeDeclaration = recovery || Boolean(decl(head, ts.NodeFlags.Const))
                const cell = decl(captureBeforeDeclaration ? next : head, ts.NodeFlags.Let)
                const before = recovery ? decl(head, ts.NodeFlags.Let) : decl(captureBeforeDeclaration ? head : next, ts.NodeFlags.Const)
                const name = cell && ts.isIdentifier(cell.name) && cell.name.text
                const firstResult = before && ts.isIdentifier(before.name) && before.name.text
                const helper = fn.name && ts.isIdentifier(fn.name) && fn.name.text
                const formal = ts.isIdentifier(parameter.name) && parameter.name.text
                const named = (node, label) => node && ts.isIdentifier(node) && node.text === label
                const plus = node => node && ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken
                const call = node => node && ts.isCallExpression(node) && !node.questionDotToken && !node.typeArguments &&
                  named(node.expression, helper) && node.arguments.length === 0
                const assign = ts.isExpressionStatement(update) && update.expression
                const rhs = assign && ts.isBinaryExpression(assign) && assign.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
                  named(assign.left, name) && assign.right
                const body = fn.body?.statements
                const observeCall = body?.length === 2 && ts.isExpressionStatement(body[0]) && body[0].expression
                const result = body?.at(-1), valueExpr = result && ts.isReturnStatement(result) && result.expression
                const returned = ts.isReturnStatement(finish) && finish.expression
                function admissibleRecovery() {
                  if (!ts.isTryStatement(guarded) || guarded.finallyBlock || !guarded.catchClause ||
                      guarded.tryBlock.statements.length !== 1 || guarded.catchClause.block.statements.length !== 1) return false
                  const [initial] = guarded.tryBlock.statements, [recover] = guarded.catchClause.block.statements
                  const assignment = ts.isExpressionStatement(initial) && initial.expression
                  const effect = ts.isExpressionStatement(recover) && recover.expression
                  const binding = guarded.catchClause.variableDeclaration
                  return binding && !binding.type && !binding.initializer && ts.isIdentifier(binding.name) &&
                    closureArgumentName(binding.name.text) && ![name, firstResult, helper, formal, n].includes(binding.name.text) &&
                    before.initializer && ts.isNumericLiteral(before.initializer) && Number(before.initializer.text) === 0 &&
                    assignment && ts.isBinaryExpression(assignment) && assignment.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
                    named(assignment.left, firstResult) && call(assignment.right) && effect && ts.isCallExpression(effect) &&
                    !effect.questionDotToken && !effect.typeArguments && named(effect.expression, 'observe') &&
                    effect.arguments.length === 1 && named(effect.arguments[0], formal)
                }
                check([name, firstResult, helper, formal].every(closureArgumentName) &&
                  new Set([name, firstResult, helper, formal, n]).size === 5 &&
                  !initializer.type && !initializer.typeParameters && !parameter.initializer && !parameter.dotDotDotToken &&
                  !parameter.type && !parameter.questionToken && !parameter.modifiers?.length &&
                  !cell.type && !cell.exclamationToken && !before.type && !before.exclamationToken &&
                  named(cell.initializer, formal) && (recovery ? admissibleRecovery() : call(before.initializer)) &&
                  plus(rhs) && named(rhs.left, formal) && ts.isNumericLiteral(rhs.right) &&
                  !fn.modifiers?.length && !fn.asteriskToken && !fn.parameters.length && !fn.type && !fn.typeParameters &&
                  [1, 2].includes(body?.length) && (body.length === 1 || observeCall && ts.isCallExpression(observeCall) &&
                    !observeCall.questionDotToken && !observeCall.typeArguments && named(observeCall.expression, 'observe') &&
                    observeCall.arguments.length === 1 && named(observeCall.arguments[0], name)) &&
                  plus(valueExpr) && named(valueExpr.left, name) && ts.isNumericLiteral(valueExpr.right) &&
                  plus(returned) && named(returned.left, firstResult) && call(returned.right),
                'Expected bounded live local function capture')
                const descriptor = ['bounded-ordinary-expression', [recovery ? 'local-function-capture-recovery' : captureBeforeDeclaration ? 'local-function-capture-tdz' : 'local-function-live', helper, name, value(rhs.right)[1],
                  value(valueExpr.right)[1], body.length === 2]]
                check(isBoundedExpressionBody(descriptor), 'Expected typed live local function capture')
                bindings.push([n, false, modifiers.length !== 0])
                emit(['eval-default-callable', descriptor, n])
                continue
              }
              if (first && ts.isVariableStatement(first) && initializer.body.statements.length === 3) {
                const [probe, declaration, finish] = initializer.body.statements
                const localDecl = stmt => ts.isVariableStatement(stmt) && !stmt.modifiers?.length &&
                  stmt.declarationList.flags & ts.NodeFlags.Const && stmt.declarationList.declarations.length === 1 &&
                  stmt.declarationList.declarations[0]
                const nestedDecl = ts.isFunctionDeclaration(declaration) ? declaration : localDecl(declaration)
                const nestedName = nestedDecl?.name && ts.isIdentifier(nestedDecl.name) && nestedDecl.name.text
                const firstDecl = localDecl(probe), call = firstDecl?.initializer
                if (nestedName && call && ts.isCallExpression(call) && ts.isIdentifier(call.expression) && call.expression.text === nestedName) {
                  const declarationForm = ts.isFunctionDeclaration(declaration)
                  const fn = declarationForm ? declaration : nestedDecl.initializer
                  const output = ts.isIdentifier(firstDecl.name) && firstDecl.name.text
                  const formal = ts.isIdentifier(parameter.name) && parameter.name.text
                  const named = (node, label) => node && ts.isIdentifier(node) && node.text === label
                  const body = fn && (declarationForm || ts.isArrowFunction(fn)) && fn.body && ts.isBlock(fn.body) && fn.body.statements
                  const observation = body?.length === 2 && ts.isExpressionStatement(body[0]) && body[0].expression
                  const ret = body?.at(-1), result = ret && ts.isReturnStatement(ret) && ret.expression
                  check([output, nestedName, formal].every(closureArgumentName) && new Set([output, nestedName, formal, n]).size === 4 &&
                    !initializer.type && !initializer.typeParameters && !parameter.initializer && !parameter.dotDotDotToken &&
                    !parameter.type && !parameter.questionToken && !parameter.modifiers?.length &&
                    !firstDecl.type && !firstDecl.exclamationToken && !call.questionDotToken && !call.typeArguments && !call.arguments.length &&
                    fn && !fn.modifiers?.length && !fn.type && !fn.typeParameters && !fn.asteriskToken && !fn.parameters.length &&
                    (declarationForm || !nestedDecl.type && !nestedDecl.exclamationToken) && [1, 2].includes(body?.length) &&
                    (body.length === 1 || observation && ts.isCallExpression(observation) && !observation.questionDotToken &&
                      !observation.typeArguments && named(observation.expression, 'observe') && observation.arguments.length === 1 &&
                      named(observation.arguments[0], formal)) &&
                    result && ts.isBinaryExpression(result) && result.operatorToken.kind === ts.SyntaxKind.PlusToken &&
                    named(result.left, formal) && ts.isNumericLiteral(result.right) &&
                    ts.isReturnStatement(finish) && named(finish.expression, output), 'Expected bounded local function declaration probe')
                  const descriptor = ['bounded-ordinary-expression', ['local-function-hoist', declarationForm ? 'function' : 'const',
                    nestedName, value(result.right)[1], body.length === 2]]
                  check(isBoundedExpressionBody(descriptor), 'Expected typed local function declaration probe')
                  bindings.push([n, false, modifiers.length !== 0])
                  emit(['eval-default-callable', descriptor, n])
                  continue
                }
              }
              if (first && ts.isVariableStatement(first)) {
                const [setup, loop, returned] = initializer.body.statements
                const empty = ts.isVariableStatement(setup) && !setup.modifiers?.length &&
                  setup.declarationList.flags & ts.NodeFlags.Let && [...setup.declarationList.declarations]
                if (empty?.length === 2 && empty.every(decl => !decl.initializer && !decl.type && !decl.exclamationToken && ts.isIdentifier(decl.name)) &&
                    loop && ts.isForStatement(loop) && returned && ts.isReturnStatement(returned)) {
                  const [left, right] = empty.map(decl => decl.name.text)
                  const setupLoop = loop.initializer && ts.isVariableDeclarationList(loop.initializer) &&
                    loop.initializer.flags & ts.NodeFlags.Let && loop.initializer.declarations.length === 1 && loop.initializer.declarations[0]
                  const counter = setupLoop && ts.isIdentifier(setupLoop.name) && setupLoop.name.text
                  const numeral = (node, v) => node && ts.isNumericLiteral(node) && Number(node.text) === v
                  const named = (node, name) => node && ts.isIdentifier(node) && node.text === name
                  const guard = loop.condition, update = loop.incrementor, result = returned.expression
                  const store = ts.isBlock(loop.statement) && loop.statement.statements.length === 1 && loop.statement.statements[0]
                  const branch = store && ts.isIfStatement(store) && store.expression
                  check(initializer.body.statements.length === 3 && !initializer.type && !initializer.typeParameters &&
                    ts.isIdentifier(parameter.name) && !parameter.dotDotDotToken && !parameter.initializer && !parameter.type &&
                    !parameter.questionToken && !parameter.modifiers?.length &&
                    [left, right, counter].every(closureArgumentName) &&
                    new Set([left, right, counter, n, parameter.name.text]).size === 5 &&
                    !setupLoop.type && !setupLoop.exclamationToken && numeral(setupLoop.initializer, 0) &&
                    guard && ts.isBinaryExpression(guard) && guard.operatorToken.kind === ts.SyntaxKind.LessThanToken &&
                    named(guard.left, counter) && numeral(guard.right, 2) &&
                    update && ts.isPostfixUnaryExpression(update) && update.operator === ts.SyntaxKind.PlusPlusToken &&
                    named(update.operand, counter) && branch && ts.isBinaryExpression(branch) &&
                    branch.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken && named(branch.left, counter) &&
                    numeral(branch.right, 0) && result && ts.isBinaryExpression(result) &&
                    result.operatorToken.kind === ts.SyntaxKind.PlusToken, 'Expected bounded per-iteration capture')
                  const bodyReadsCounter = (stmt, target) => {
                    const expr = stmt && ts.isExpressionStatement(stmt) && stmt.expression
                    const arrow = expr && ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
                      named(expr.left, target) && expr.right
                    return arrow && ts.isArrowFunction(arrow) && !arrow.modifiers?.length && !arrow.type && !arrow.typeParameters &&
                      arrow.parameters.length === 0 && named(arrow.body, counter)
                  }
                  const projection = (expr, target) => {
                    const arg = ts.isCallExpression(expr) && !expr.questionDotToken && !expr.typeArguments &&
                      ts.isIdentifier(expr.expression) && expr.arguments.length === 1 && expr.arguments[0]
                    return arg && ts.isCallExpression(arg) && !arg.questionDotToken && !arg.typeArguments &&
                      named(arg.expression, target) && arg.arguments.length === 0 &&
                      ![left, right, counter, n, parameter.name.text].includes(expr.expression.text) && id(expr.expression)
                  }
                  const a = projection(result.left, left), b = projection(result.right, right)
                  check(bodyReadsCounter(store.thenStatement, left) && bodyReadsCounter(store.elseStatement, right) &&
                    a && b, 'Expected owned captured-cell calls')
                  const descriptor = ['bounded-ordinary-expression', ['iteration-captures', counter, [left, right], a, b]]
                  check(isBoundedExpressionBody(descriptor), 'Expected valid per-iteration capture')
                  bindings.push([n, false, modifiers.length !== 0])
                  emit(['eval-default-callable', descriptor, n])
                  continue
                }
              }
              if (first && ts.isVariableStatement(first)) {
                check(!initializer.type && !initializer.typeParameters && ts.isIdentifier(parameter.name) &&
                  !parameter.dotDotDotToken && !parameter.initializer && !parameter.type && !parameter.questionToken &&
                  !parameter.modifiers?.length, 'Expected typed bounded local parameter')
                const names = new Map(), steps = [], statements = initializer.body.statements
                check(statements.length >= 2 && statements.length <= 4, 'Expected bounded local body')
                function localAssignment(stmt) {
                  const assignment = stmt && ts.isExpressionStatement(stmt) && stmt.expression
                  return assignment && ts.isBinaryExpression(assignment) &&
                    assignment.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(assignment.left)
                    ? assignment : null
                }
                function countedHeader(stmt) {
                    const init = stmt.initializer, condition = stmt.condition, increment = stmt.incrementor
                    const decl = init && ts.isVariableDeclarationList(init) && init.flags & ts.NodeFlags.Let &&
                      init.declarations.length === 1 && init.declarations[0]
                    check(decl?.initializer && ts.isIdentifier(decl.name) && !decl.type && !decl.exclamationToken &&
                      closureArgumentName(decl.name.text) && ![parameter.name.text, n].includes(decl.name.text) &&
                      ts.isNumericLiteral(decl.initializer) && Number(decl.initializer.text) === 0 &&
                      condition && ts.isBinaryExpression(condition) && condition.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken &&
                      increment && ts.isPostfixUnaryExpression(increment) && increment.operator === ts.SyntaxKind.PlusPlusToken &&
                      ts.isIdentifier(increment.operand) && increment.operand.text === decl.name.text,
                    'Expected a bounded counted for loop')
                    const idx = decl.name.text
                    const [limit, cap] = [condition.left, condition.right].map(operand => {
                      check(ts.isBinaryExpression(operand) && operand.operatorToken.kind === ts.SyntaxKind.LessThanToken &&
                        ts.isIdentifier(operand.left) && operand.left.text === idx, 'Expected counted for guards')
                      return operand.right
                    })
                    check((ts.isNumericLiteral(limit) || ts.isIdentifier(limit) && limit.text === parameter.name.text) &&
                      ts.isNumericLiteral(cap) && [1, 2, 3].includes(Number(cap.text)), 'Expected a numeric limit and at most three loop iterations')
                    return { idx, limit, cap }
                }
                for (const statement of statements.slice(0, -1)) {
                  const loopLabel = ts.isLabeledStatement(statement) && ts.isForStatement(statement.statement) ? statement.label.text : null
                  const stmt = loopLabel ? statement.statement : statement
                  if (ts.isTryStatement(stmt)) {
                    check(!steps.some(([op]) => op === 'catch-tdz'), 'Expected one bounded TDZ handler')
                    steps.push(['catch-tdz', null, stmt])
                    continue
                  }
                  if (ts.isLabeledStatement(stmt)) {
                    const block = stmt.statement
                    const [select, continuation] = ts.isBlock(block) ? block.statements : []
                    const following = localAssignment(continuation)
                    const label = stmt.label.text
                    check(ts.isBlock(block) && block.statements.length === 2 && select && ts.isSwitchStatement(select) &&
                      following && closureArgumentName(label), 'Expected bounded labeled switch block')
                    const clauses = select.caseBlock.clauses
                    check(clauses.length === 3 && ts.isCaseClause(clauses[0]) && ts.isCaseClause(clauses[1]) &&
                      ts.isDefaultClause(clauses[2]), 'Expected bounded labeled switch clauses')
                    const arms = clauses.map((arm, i) => {
                      const [head, tail] = arm.statements, assignment = localAssignment(head)
                      check(assignment && assignment.left.text === following.left.text &&
                        arm.statements.length === (i < 2 ? 2 : 1) &&
                        (i === 2 || ts.isNumericLiteral(arm.expression) && ts.isBreakStatement(tail) &&
                          (i === 0 ? tail.label?.text === label : !tail.label)), 'Invalid bounded break target or switch arm')
                      return [i < 2 ? value(arm.expression)[1] : null, assignment.right, i === 0 ? label : i === 1 ? true : false]
                    })
                    steps.push(['switch-set', following.left.text, select.expression, { arms, targetLabel: label, following: following.right }])
                    continue
                  }
                  if (ts.isSwitchStatement(stmt)) {
                    const clauses = stmt.caseBlock.clauses
                    const tested = clauses.length === 3 && ts.isDefaultClause(clauses[1])
                    check(clauses.length === 3 && ts.isCaseClause(clauses[0]) && (tested ?
                      ts.isCaseClause(clauses[2]) : ts.isCaseClause(clauses[1]) && ts.isDefaultClause(clauses[2])),
                    'Expected two bounded numeric cases and a supported default')
                    let target, caseLocal
                    const arms = clauses.map((clause, index) => {
                      let body = [...clause.statements]
                      let initializer
                      if (!tested && index === 0 && body.length === 2 && ts.isVariableStatement(body[0])) {
                        const [declaration] = body
                        const decl = !declaration.modifiers?.length && declaration.declarationList.flags & ts.NodeFlags.Const &&
                          declaration.declarationList.declarations.length === 1 && declaration.declarationList.declarations[0]
                        check(decl?.initializer && !decl.type && !decl.exclamationToken && ts.isIdentifier(decl.name) &&
                          closureArgumentName(decl.name.text) && ![n, parameter.name.text].includes(decl.name.text),
                        'Expected one bounded CaseBlock const')
                        caseLocal = decl.name.text
                        initializer = decl.initializer
                        body = body.slice(1)
                      }
                      const [head, tail] = body
                      const assignment = localAssignment(head)
                      check(assignment && (target === undefined || target === assignment.left.text),
                        'Expected one shared switch local')
                      target = assignment.left.text
                      const breaks = tail && ts.isBreakStatement(tail) && !tail.label
                      check((body.length === 1 || body.length === 2 && breaks) &&
                        (index === (tested ? 2 : 1) ? breaks : !breaks),
                      'Expected bounded fall-through and one default-isolating break')
                      const fallback = index === (tested ? 1 : 2)
                      if (!fallback) check(tested ? ts.isCallExpression(clause.expression) :
                        ts.isNumericLiteral(clause.expression) || caseLocal && ts.isCallExpression(clause.expression),
                      'Expected bounded numeric literal or known case test')
                      return [fallback ? null : ts.isNumericLiteral(clause.expression) ? value(clause.expression)[1] : clause.expression,
                        assignment.right, Boolean(breaks), initializer]
                    })
                    steps.push(['switch-set', target, stmt.expression, { tested, arms, caseLocal }])
                    continue
                  }
                  if (ts.isWhileStatement(stmt) || ts.isDoStatement(stmt)) {
                    const guard = stmt.expression, block = stmt.statement
                    const statements = ts.isBlock(block) ? block.statements : []
                    const [update, decrement] = statements
                    const assignment = localAssignment(update)
                    const step = decrement && ts.isExpressionStatement(decrement) && decrement.expression
                    check(ts.isBinaryExpression(guard) && guard.operatorToken.kind === ts.SyntaxKind.LessThanToken &&
                      ts.isNumericLiteral(guard.left) && Number(guard.left.text) === 0 && ts.isIdentifier(guard.right) &&
                      statements.length === 2 && assignment && step && ts.isPostfixUnaryExpression(step) &&
                      step.operator === ts.SyntaxKind.MinusMinusToken && ts.isIdentifier(step.operand) &&
                      step.operand.text === guard.right.text && assignment.left.text !== guard.right.text,
                    'Expected one bounded while accumulator and a decrement')
                    const counter = guard.right.text
                    const init = steps.find(([op, name]) => op === 'let' && name === counter)?.[2]
                    const condition = init && ts.isConditionalExpression(init) && init.condition
                    check(condition && ts.isBinaryExpression(condition) && condition.operatorToken.kind === ts.SyntaxKind.LessThanToken &&
                      ts.isIdentifier(condition.left) && condition.left.text === parameter.name.text &&
                      ts.isNumericLiteral(condition.right) && [1, 2, 3].includes(Number(condition.right.text)) &&
                      ts.isIdentifier(init.whenTrue) && init.whenTrue.text === parameter.name.text &&
                      ts.isNumericLiteral(init.whenFalse) && Number(init.whenFalse.text) === Number(condition.right.text),
                    'Expected a source-clamped while counter')
                    steps.push(['while-set', assignment.left.text, assignment.right,
                      { counter, cap: Number(condition.right.text), postTest: ts.isDoStatement(stmt) }])
                    continue
                  }
                  if (ts.isForStatement(stmt)) {
                    const { idx, limit, cap } = countedHeader(stmt)
                    const body = ts.isBlock(stmt.statement) ? [...stmt.statement.statements] : [stmt.statement]
                    const assignment = localAssignment(body.at(-1))
                    check(body.length <= 3 && assignment && assignment.left.text !== idx, 'Expected one owned loop accumulator assignment')
                    if (loopLabel) {
                      let [select] = body, nested
                      if (select && ts.isLabeledStatement(select) && ts.isForStatement(select.statement)) {
                        const innerLabel = select.label.text, inner = select.statement
                        const innerBody = ts.isBlock(inner.statement) ? [...inner.statement.statements] : []
                        const suffix = innerBody.length === 2 && localAssignment(innerBody[1])
                        const header = countedHeader(inner)
                        check(closureArgumentName(innerLabel) && innerLabel !== loopLabel && header.idx !== idx &&
                          Number(cap.text) * Number(header.cap.text) <= 4 &&
                          suffix && suffix.left.text === assignment.left.text, 'Invalid bounded nested labeled loop')
                        nested = { ...header, label: innerLabel, suffix: suffix.right }
                        select = innerBody[0]
                      }
                      check(closureArgumentName(loopLabel) && body.length === 2 && select && ts.isSwitchStatement(select),
                        'Expected a bounded labeled loop with nested switch')
                      const allowed = tail => tail?.label && [loopLabel, nested?.label].includes(tail.label.text)
                      const clauses = select.caseBlock.clauses
                      check(clauses.length === 3 && ts.isCaseClause(clauses[0]) && ts.isCaseClause(clauses[1]) &&
                        ts.isDefaultClause(clauses[2]), 'Expected bounded labeled loop clauses')
                      const arms = clauses.map((arm, i) => {
                        const [head, tail] = arm.statements, written = localAssignment(head)
                        check(written && written.left.text === assignment.left.text &&
                          arm.statements.length === (i === 2 ? 1 : 2) &&
                          (i === 2 || ts.isNumericLiteral(arm.expression) &&
                            (ts.isContinueStatement(tail) && allowed(tail) ||
                              ts.isBreakStatement(tail) && (!tail.label || allowed(tail)))),
                          'Invalid bounded loop continue target or switch arm')
                        const control = i === 2 ? false : tail.label ?
                          [ts.isContinueStatement(tail) ? 'continue' : 'break', tail.label.text] : true
                        return [i < 2 ? value(arm.expression)[1] : null, written.right, control]
                      })
                      steps.push(['for-set', assignment.left.text, assignment.right,
                        { idx, limit, cap: Number(cap.text), loopLabel, arms, nested, discriminant: select.expression }])
                      continue
                    }
                    const guards = body.slice(0, -1).map(guard => {
                      check(ts.isIfStatement(guard) && !guard.elseStatement, 'Expected bounded loop control guard')
                      const arm = ts.isBlock(guard.thenStatement) && guard.thenStatement.statements.length === 1 ?
                        guard.thenStatement.statements[0] : guard.thenStatement
                      check((ts.isContinueStatement(arm) || ts.isBreakStatement(arm)) && !arm.label,
                        'Expected unlabeled break or continue')
                      return [guard.expression, ts.isBreakStatement(arm) ? 'break' : 'continue']
                    })
                    steps.push(['for-set', assignment.left.text, assignment.right, { idx, limit, cap: Number(cap.text), guards }])
                    continue
                  }
                  if (ts.isIfStatement(stmt)) {
                    const clause = stmt.thenStatement
                    const branch = ts.isBlock(clause) && clause.statements.length === 1 ? clause.statements[0] : clause
                    const assignment = localAssignment(branch)
                    check(!stmt.elseStatement && assignment, 'Expected a bounded conditional local assignment')
                    steps.push(['if-set', assignment.left.text, assignment.right, stmt.expression])
                    continue
                  }
                  if (ts.isBlock(stmt)) {
                    check(!steps.some(([op]) => op === 'block'), 'Expected one bounded lexical block')
                    steps.push(['block', null, stmt])
                    continue
                  }
                  const assignment = localAssignment(stmt)
                  if (assignment) {
                    steps.push(['set', assignment.left.text, assignment.right])
                    continue
                  }
                  const decl = ts.isVariableStatement(stmt) && !stmt.modifiers?.length &&
                    stmt.declarationList.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const) &&
                    stmt.declarationList.declarations.length === 1 && stmt.declarationList.declarations[0]
                  check(decl?.initializer && !decl.type && !decl.exclamationToken && ts.isIdentifier(decl.name) &&
                    closureArgumentName(decl.name.text) && decl.name.text !== parameter.name.text && !names.has(decl.name.text) &&
                    names.size < 2, 'Expected fresh bounded local binding')
                  check(decl.name.text !== n, 'Expected local not to shadow a callable')
                  names.set(decl.name.text, Boolean(stmt.declarationList.flags & ts.NodeFlags.Let))
                  steps.push(['let', decl.name.text, decl.initializer])
                }
                const live = new Set(), lowered = [], mutable = new Set()
                check(steps.filter(([op]) => op === 'set' || op === 'if-set' || op === 'for-set' || op === 'while-set' || op === 'switch-set').length <= 1, 'Expected at most one bounded local assignment')
                for (const [op, name, , detail] of steps) {
                  if (op === 'set' || op === 'if-set' || op === 'for-set' || op === 'while-set' || op === 'switch-set') {
                    check(names.get(name) === true, 'Expected an assignable let binding, not const')
                    mutable.add(name)
                    if (op === 'while-set') {
                      check(names.get(detail.counter) === true, 'Expected mutable while counter')
                      mutable.add(detail.counter)
                    }
                  }
                }
                function lower(expr, forbidden = null, effect = 'assignment', scoped = null) {
                  const tree = boundedCallTree(expr, parameter.name.text, n, 0, scoped ? new Set([...names.keys(), ...[scoped].flat()]) : names, defaultTuples, typedResults)
                  function validate([op, a, b, c]) {
                    if (op === 'local') {
                      if (a === scoped && effect === 'case-scope') return ['case-local', a]
                      check(live.has(a) || [scoped].flat().includes(a), 'Local used before initialization')
                      if (a === forbidden && effect === 'tdz') return ['tdz-local', a]
                      check(a !== forbidden, effect === 'shadow' ? 'Shadowed local used before initialization' : 'Self-read outside the bounded assignment subset')
                    }
                    if (op === 'call') return [op, a, validate(b)]
                    if (op === 'typed-call') return [op, a, b, validate(c)]
                    if (op === 'call-tuple' || op === 'call-rest') return [op, a, b.map(validate), ...(c ? [c] : [])]
                    if (op === 'add' || op === 'less' || op === 'strict-scalar-equal') return [op, validate(a), validate(b)]
                    if (op === 'choose') return [op, validate(a), validate(b), validate(c)]
                    return ['argument', 'omitted-parameter', 'undefined-global', 'undefined-value', 'rest-length', 'arguments-length', 'explicit-undefined-argument'].includes(op) ? [op] : [op, a]
                  }
                  return validate(tree)
                }
                for (const [op, name, expr, condition] of steps) {
                  if (op === 'switch-set') {
                    check(live.has(name), 'Expected initialized switch accumulator')
                    const { tested, arms, caseLocal, targetLabel, following } = condition
                    if (targetLabel) {
                      lowered.push(['block', null, ['switch-label', name, lower(expr),
                        arms.map(([test, rhs, target]) => [test, lower(rhs), target]), [targetLabel, lower(following)]]])
                      continue
                    }
                    const shadow = caseLocal && names.has(caseLocal)
                    check(!caseLocal || caseLocal !== name && (!shadow || live.has(caseLocal)), 'Expected distinct initialized CaseBlock shadow')
                    const phase = shadow ? 'switch-case-shadow' : caseLocal ? 'switch-case-scope' :
                      tested ? 'switch-number-tests' : 'switch-number'
                    const lowerBody = node => lower(node, null, 'case-scope', caseLocal)
                    lowered.push(['block', null, [phase, name, lower(expr),
                      arms.map(([label, rhs, breaks, initializer]) => [label !== null && typeof label !== 'number' ? lowerBody(label) : label,
                        lowerBody(rhs), breaks, ...(initializer ? [lowerBody(initializer)] : [])]),
                      ...(caseLocal ? [caseLocal] : [])]])
                    continue
                  }
                  if (op === 'while-set') {
                    const { counter, cap, postTest } = condition
                    check(live.has(counter) && live.has(name), 'Expected initialized while counter and accumulator')
                    lowered.push(['block', null, [postTest ? 'do-while-count' : 'while-count', counter, cap,
                      ['set', name, lower(expr), ['number', 0]]]])
                    continue
                  }
                  if (op === 'for-set') {
                    const { idx, limit, cap, guards, loopLabel, arms, discriminant, nested } = condition
                    check(!names.has(idx) && live.has(name), 'Expected fresh counter and initialized accumulator')
                    if (nested) {
                      check(!names.has(nested.idx), 'Expected fresh nested counter')
                      const inside = node => lower(node, null, 'assignment', [idx, nested.idx])
                      const switchBody = ['switch-loop-targets', name, inside(discriminant),
                        arms.map(([test, rhs, target]) => [test, inside(rhs), target]), [nested.label, inside(nested.suffix)]]
                      const inner = ['for-label', nested.idx, lower(nested.limit), Number(nested.cap.text), switchBody, nested.label]
                      lowered.push(['block', null, ['for-nested-label', idx, lower(limit), cap,
                        ['loop-suffix', inner, name, lower(expr, null, 'assignment', idx)], loopLabel]])
                      continue
                    }
                    if (loopLabel) {
                      const inside = node => lower(node, null, 'assignment', idx)
                      const legacy = arms[0][2]?.[0] === 'continue' && arms[1][2] === true
                      const switchBody = [legacy ? 'switch-loop' : 'switch-loop-targets', name, inside(discriminant),
                        arms.map(([test, rhs, target], i) => [test, inside(rhs), legacy && i === 0 ? loopLabel : target]),
                        [loopLabel, inside(expr)]]
                      lowered.push(['block', null, ['for-label', idx, lower(limit), cap, switchBody, loopLabel]])
                      continue
                    }
                    const body = guards.reduceRight((next, [guard, kind]) =>
                      ['choose', lower(guard, null, 'assignment', idx), ['loop-control', kind], next],
                    ['set', name, lower(expr, null, 'assignment', idx), ['number', 0]])
                    lowered.push(['block', null, ['for-count', idx, lower(limit), cap, body]])
                    continue
                  }
                  if (op === 'if-set') {
                    check(live.has(name), 'Local used before initialization')
                    lowered.push(['block', null, ['choose', lower(condition),
                      ['set', name, lower(expr, name), ['number', 0]], ['number', 0]]])
                    continue
                  }
                  if (op === 'block' || op === 'catch-tdz') {
                    const handler = op === 'catch-tdz' && expr.catchClause
                    const block = handler ? expr.tryBlock : expr
                    const [head, tail] = block.statements ?? []

                    if (handler) {
                      const caught = handler.variableDeclaration
                      const [statement] = handler.block.statements
                      const call = statement && ts.isExpressionStatement(statement) && statement.expression
                      check(!expr.finallyBlock && caught && !caught.type && !caught.initializer && ts.isIdentifier(caught.name) &&
                        closureArgumentName(caught.name.text) && !names.has(caught.name.text) && caught.name.text !== parameter.name.text &&
                        handler.block.statements.length === 1 && call && ts.isCallExpression(call) && !call.questionDotToken &&
                        !call.typeArguments && ts.isIdentifier(call.expression) && call.expression.text === 'observe' &&
                        call.arguments.length === 1 && ts.isNumericLiteral(call.arguments[0]), 'Expected bounded language-error observation')
                      const assignment = head && ts.isExpressionStatement(head) && head.expression
                      if (assignment && ts.isBinaryExpression(assignment) &&
                          assignment.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(assignment.left)) {
                        const name = assignment.left.text
                        check(block.statements.length === 1 && live.has(name) && names.get(name) === false,
                          'Expected initialized const for bounded immutable assignment')
                        const rhs = lower(assignment.right)
                        check(rhs[0] === 'call', 'Expected bounded known call as immutable assignment value')
                        lowered.push(['block', null, ['catch-const-write', ['const-write-error', name, rhs],
                          ['observe-value', lower(call.arguments[0])]]])
                        continue
                      }
                    }
                    const declaration = head && ts.isVariableStatement(head) && !head.modifiers?.length &&
                      head.declarationList.flags & ts.NodeFlags.Let && head.declarationList.declarations.length === 1 &&
                      head.declarationList.declarations[0]
                    check((handler ? block.statements.length === 1 : block.statements?.length === 2) && declaration?.initializer && !declaration.type &&
                      !declaration.exclamationToken && ts.isIdentifier(declaration.name) && live.has(declaration.name.text) &&
                      (handler || ts.isExpressionStatement(tail) && ts.isCallExpression(tail.expression)), 'Expected bounded lexical shadow block')
                    const shadow = declaration.name.text
                    if (handler) {
                      const call = handler.block.statements[0].expression
                      const tryTree = ['let-shadow', shadow, lower(declaration.initializer, shadow, 'tdz'), ['number', 0]]
                      lowered.push(['block', null, ['catch-tdz', tryTree, ['observe-value', lower(call.arguments[0])]]])
                    } else lowered.push(['block', null, ['let-shadow', shadow,
                      lower(declaration.initializer, shadow, 'shadow'), lower(tail.expression)]])
                    continue
                  }
                  if (op === 'set') check(live.has(name), 'Local used before initialization')
                  lowered.push([op === 'let' && mutable.has(name) ? 'let-mutable' : op, name, lower(expr, op === 'set' ? name : null)])
                  if (op === 'let') live.add(name)
                }
                const ret = statements[statements.length - 1]
                let terminal
                if (ts.isTryStatement(ret) && ret.finallyBlock) {
                  const [attempt] = ret.tryBlock.statements, [final] = ret.finallyBlock.statements
                  check(!ret.catchClause && ret.tryBlock.statements.length === 1 && attempt &&
                    ((ts.isReturnStatement(attempt) || ts.isThrowStatement(attempt)) && attempt.expression || ts.isTryStatement(attempt)) &&
                    ret.finallyBlock.statements.length === 1 && final &&
                    (ts.isReturnStatement(final) || ts.isThrowStatement(final) ||
                      ts.isExpressionStatement(final) && ts.isCallExpression(final.expression)) && final.expression,
                  'Expected bounded try/finally numeric completions')
                  const lowerCompletion = stmt => ts.isThrowStatement(stmt) ? ['throw-number', lower(stmt.expression)] : lower(stmt.expression)
                  let body
                  if (ts.isTryStatement(attempt)) {
                    const handler = attempt.catchClause, binding = handler?.variableDeclaration
                    const [firstThrow] = attempt.tryBlock.statements
                    const [rethrow] = handler?.block.statements ?? []
                    check(ts.isExpressionStatement(final) && !attempt.finallyBlock && attempt.tryBlock.statements.length === 1 &&
                      firstThrow && ts.isThrowStatement(firstThrow) && firstThrow.expression &&
                      binding && ts.isIdentifier(binding.name) && !binding.type && !binding.initializer &&
                      closureArgumentName(binding.name.text) && !names.has(binding.name.text) &&
                      binding.name.text !== parameter.name.text && binding.name.text !== n &&
                      handler.block.statements.length === 1 && rethrow && ts.isThrowStatement(rethrow) &&
                      rethrow.expression && ts.isIdentifier(rethrow.expression) && rethrow.expression.text === binding.name.text,
                    'Expected bounded catch rethrow before normal cleanup')
                    const caught = binding.name.text
                    body = ['catch-number', caught, ['throw-number-at', 1, lower(firstThrow.expression)],
                      ['throw-number-at', 2, ['local', caught]]]
                  } else body = lowerCompletion(attempt)
                  terminal = [ts.isExpressionStatement(final) ? 'finally-normal' : 'finally-return', body, lowerCompletion(final)]
                } else if (ts.isTryStatement(ret) && ret.catchClause && !ret.catchClause.variableDeclaration) {
                  const [attempt] = ret.tryBlock.statements, [recover] = ret.catchClause.block.statements
                  check(ret.tryBlock.statements.length === 1 && attempt && ts.isReturnStatement(attempt) && attempt.expression &&
                    ret.catchClause.block.statements.length === 1 && recover && ts.isReturnStatement(recover) && recover.expression,
                  'Expected bounded parameter ReferenceError catch return')
                  terminal = ['catch-parameter-reference', lower(attempt.expression), lower(recover.expression)]
                } else if (ts.isTryStatement(ret)) {
                  const handler = ret.catchClause, binding = handler?.variableDeclaration
                  const [tryStmt] = ret.tryBlock.statements
                  const [returnStmt] = handler?.block.statements ?? []
                  check(!ret.finallyBlock && ret.tryBlock.statements.length === 1 && tryStmt && (ts.isThrowStatement(tryStmt) || ts.isReturnStatement(tryStmt)) &&
                    tryStmt.expression && binding && ts.isIdentifier(binding.name) && !binding.type && !binding.initializer &&
                    closureArgumentName(binding.name.text) && !names.has(binding.name.text) &&
                    binding.name.text !== parameter.name.text && binding.name.text !== n &&
                    handler.block.statements.length === 1 && returnStmt && ts.isReturnStatement(returnStmt) && returnStmt.expression,
                  'Expected bounded numeric throw and scoped catch return')
                  const attempt = lower(tryStmt.expression)
                  const tryTree = ts.isThrowStatement(tryStmt) ? ['throw-number', attempt] : attempt
                  check(['throw-number', 'add', 'call', 'call-tuple'].includes(tryTree[0]), 'Expected bounded throw or ordinary call expression')
                  const caught = binding.name.text
                  names.set(caught, false)
                  live.add(caught)
                  terminal = ['catch-number', caught, tryTree, lower(returnStmt.expression)]
                } else {
                  check(ts.isReturnStatement(ret) && ret.expression, 'Expected final bounded local return')
                  terminal = lower(ret.expression)
                }
                const descriptor = ['bounded-ordinary-expression', lowered.reduceRight((body, [op, name, init]) =>
                  op === 'block' ? [op, init, body] : [op, name, init, body], terminal)]
                check(isBoundedExpressionBody(descriptor), 'Expected typed bounded local expression')
                bindings.push([n, false, modifiers.length !== 0])
                emit(['eval-default-callable', descriptor, n])
                continue
              }
              const call = first && ts.isExpressionStatement(first) && first.expression
              const tail = last && ts.isReturnStatement(last) && last.expression
              if (call && ts.isCallExpression(call) && tail &&
                  (!ts.isBinaryExpression(tail) || tail.operatorToken.kind !== ts.SyntaxKind.PlusToken) &&
                  initializer.body.statements.length === 2) {
                check(!initializer.type && !initializer.typeParameters && ts.isIdentifier(parameter.name) &&
                  closureArgumentName(parameter.name.text) && !parameter.dotDotDotToken && !parameter.initializer &&
                  !parameter.type && !parameter.questionToken && !parameter.modifiers?.length &&
                  !call.questionDotToken && !call.typeArguments && ts.isIdentifier(call.expression) && call.expression.text === 'observe' &&
                  call.arguments.length === 1, 'Expected bounded typed observation')
                const lower = expr => boundedCallTree(expr, parameter.name.text, n, 0, new Set(), defaultTuples, typedResults)
                const tree = ['block', ['observe-value', lower(call.arguments[0])], lower(tail)]
                const descriptor = ['boolean-result', 'null-result', 'string-result', 'undefined-result', 'bigint-result'].map(type => ['bounded-ordinary-expression', tree, type])
                  .find(isBoundedExpressionBody)
                check(descriptor, 'Expected typed observable Boolean or null result, or a bounded string')
                typedResults.set(n, ordinaryResultType(descriptor))
                bindings.push([n, false, modifiers.length !== 0])
                emit(['eval-default-callable', descriptor, n])
                continue
              }
              check(initializer.body.statements.length === 2 && !initializer.type && !initializer.typeParameters &&
                ts.isIdentifier(parameter.name) && !reserved(parameter.name.text) && !parameter.dotDotDotToken &&
                !parameter.initializer && !parameter.type && !parameter.questionToken && !parameter.modifiers?.length &&
                call && ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments &&
                ts.isIdentifier(call.expression) && call.expression.text === 'observe' && call.arguments.length === 1 &&
                ts.isIdentifier(call.arguments[0]) && call.arguments[0].text === parameter.name.text &&
                tail && ts.isBinaryExpression(tail) && tail.operatorToken.kind === ts.SyntaxKind.PlusToken &&
                ts.isIdentifier(tail.left) && tail.left.text === parameter.name.text && ts.isNumericLiteral(tail.right),
              'Expected bounded observable leaf')
              bindings.push([n, false, modifiers.length !== 0])
              emit(['eval-default-callable', ['bounded-ordinary-leaf', value(tail.right)[1], true], n])
              continue
            }
            if (namespaceGraph && lexical === ts.NodeFlags.Const && ts.isArrowFunction(initializer) &&
                initializer.parameters.length === 1 && ts.isBinaryExpression(initializer.body) && !initializer.modifiers?.length) {
              const parameter = initializer.parameters[0], expr = initializer.body
              check(!initializer.type && !initializer.typeParameters && ts.isIdentifier(parameter.name) && parameter.name.text !== n &&
                !parameter.dotDotDotToken && !parameter.initializer && !parameter.type && !parameter.questionToken &&
                !parameter.modifiers?.length && expr.operatorToken.kind === ts.SyntaxKind.PlusToken, 'Expected bounded ordinary callable')
              function unwrapObservation(node) {
                const comma = ts.isParenthesizedExpression(node) && node.expression
                if (!comma || !ts.isBinaryExpression(comma) || comma.operatorToken.kind !== ts.SyntaxKind.CommaToken) return { node }
                const call = comma.left
                check(!reserved(parameter.name.text) && ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments &&
                  ts.isIdentifier(call.expression) && call.expression.text === 'observe' && call.arguments.length === 1 &&
                  ts.isNumericLiteral(call.arguments[0]), 'Expected scalar observation sequence')
                return { node: comma.right, observed: value(call.arguments[0])[1] }
              }
              const left = unwrapObservation(expr.left), right = unwrapObservation(expr.right)
              if (ts.isCallExpression(left.node) && ts.isCallExpression(right.node)) {
                check(left.observed === undefined && right.observed === undefined, 'Unexpected annotation on paired calls')
                const pair = [left.node, right.node].flatMap(call => boundedCallArgument(call, parameter.name.text, n))
                bindings.push([n, false, modifiers.length !== 0])
                emit(['eval-default-callable', ['bounded-ordinary-pair', ...pair], n])
                continue
              }
              const before = ts.isNumericLiteral(left.node), literalPart = before ? left : right
              const operandPart = before ? right : left
              const literal = literalPart.node, operand = operandPart.node
              check(operandPart.observed === undefined, 'Expected observation only on literal or argument')

              check(ts.isNumericLiteral(literal), 'Expected a bounded literal operand')
              let descriptor
              if (!before && literalPart.observed === undefined && ts.isIdentifier(operand) && operand.text === parameter.name.text) {
                descriptor = ['bounded-ordinary-leaf', value(literal)[1]]
              } else {
                check(ts.isCallExpression(operand) && !operand.questionDotToken && !operand.typeArguments &&
                  ts.isIdentifier(operand.expression) && ![parameter.name.text, n].includes(operand.expression.text) &&
                  operand.arguments.length === 1, 'Expected named ordinary callee')
                const { node: arg, observed } = unwrapObservation(operand.arguments[0])
                check(ts.isBinaryExpression(arg) && arg.operatorToken.kind === ts.SyntaxKind.PlusToken &&
                  ts.isIdentifier(arg.left) && arg.left.text === parameter.name.text && ts.isNumericLiteral(arg.right),
                'Expected bounded ordinary argument')
                check((literalPart.observed === undefined) === (observed === undefined), 'Expected paired bounded observations')
                descriptor = ['bounded-ordinary-caller', id(operand.expression), value(arg.right)[1], value(literal)[1],
                  before ? 'before' : 'after', ...(observed === undefined ? [] : [literalPart.observed, observed])]
              }
              bindings.push([n, false, modifiers.length !== 0])
              emit(['eval-default-callable', descriptor, n])
              continue
            }
            if (namespaceGraph && lexical === ts.NodeFlags.Const && ts.isArrowFunction(initializer) &&
                ts.isConditionalExpression(initializer.body) && initializer.parameters.length === 1) {
              const parameter = initializer.parameters[0], expr = initializer.body, cond = expr.condition, tail = expr.whenFalse
              if (ts.isBinaryExpression(cond) && cond.operatorToken.kind === ts.SyntaxKind.LessThanToken) {
                check(!initializer.modifiers?.length && !initializer.type && !initializer.typeParameters &&
                  !parameter.dotDotDotToken && !parameter.initializer && !parameter.type && !parameter.questionToken &&
                  !parameter.modifiers?.length && ts.isIdentifier(parameter.name) && parameter.name.text !== n &&
                  ts.isIdentifier(cond.left) && cond.left.text === parameter.name.text && ts.isNumericLiteral(cond.right),
                'Expected typed scalar call condition')
                if (!ts.isCallExpression(expr.whenTrue) || !ts.isCallExpression(expr.whenFalse)) {
                  const tree = ['bounded-ordinary-expression', ['choose',
                    boundedCallTree(cond, parameter.name.text, n), boundedCallTree(expr.whenTrue, parameter.name.text, n),
                    boundedCallTree(expr.whenFalse, parameter.name.text, n)]]
                  check(isBoundedExpressionBody(tree), 'Expected bounded typed expression')
                  bindings.push([n, false, modifiers.length !== 0])
                  emit(['eval-default-callable', tree, n])
                  continue
                }
                const arms = [expr.whenTrue, expr.whenFalse].flatMap(call => boundedCallArgument(call, parameter.name.text, n))
                bindings.push([n, false, modifiers.length !== 0])
                emit(['eval-default-callable', ['bounded-ordinary-choice', value(cond.right)[1], ...arms], n])
                continue
              }
              check(!initializer.modifiers?.length && !initializer.type && !initializer.typeParameters &&
                !parameter.dotDotDotToken && !parameter.initializer && !parameter.type && !parameter.questionToken &&
                !parameter.modifiers?.length && ts.isIdentifier(parameter.name) && parameter.name.text !== n && ts.isBinaryExpression(cond) &&
                cond.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken &&
                ts.isIdentifier(cond.left) && cond.left.text === parameter.name.text && ts.isNumericLiteral(cond.right) &&
                Number(cond.right.text) === 0 && ts.isNumericLiteral(expr.whenTrue) &&
                ts.isBinaryExpression(tail) && tail.operatorToken.kind === ts.SyntaxKind.PlusToken, 'Expected bounded recursive callable')
              const before = ts.isNumericLiteral(tail.left), increment = before ? tail.left : tail.right
              const recur = before ? tail.right : tail.left
              check(ts.isNumericLiteral(increment) && ts.isCallExpression(recur) && !recur.questionDotToken && !recur.typeArguments &&
                ts.isIdentifier(recur.expression) && recur.expression.text === n && recur.arguments.length === 1, 'Expected named recursive self call')
              const decrease = recur.arguments[0]
              check(ts.isBinaryExpression(decrease) && decrease.operatorToken.kind === ts.SyntaxKind.MinusToken &&
                ts.isIdentifier(decrease.left) && decrease.left.text === parameter.name.text &&
                ts.isNumericLiteral(decrease.right) && Number(decrease.right.text) === 1, 'Expected unit recursive decrease')
              bindings.push([n, false, modifiers.length !== 0])
              emit(['eval-default-callable', ['bounded-recursion', value(expr.whenTrue)[1], value(increment)[1],
                before ? 'before' : 'after'], n])
              continue
            }
            if (namespaceGraph && lexical === ts.NodeFlags.Const && ts.isArrowFunction(initializer) &&
                ts.isCallExpression(initializer.body) && ts.isParenthesizedExpression(initializer.body.expression) &&
                ts.isConditionalExpression(initializer.body.expression.expression)) {
              const call = initializer.body, expr = call.expression.expression, cond = expr.condition
              check(!initializer.modifiers?.length && !initializer.parameters.length && !initializer.type && !initializer.typeParameters &&
                !call.arguments.length && !call.questionDotToken && !call.typeArguments && ts.isBinaryExpression(cond) &&
                cond.operatorToken.kind === ts.SyntaxKind.LessThanToken && ts.isNumericLiteral(cond.right),
              'Expected bounded closure choice')
              bindings.push([n, false, modifiers.length !== 0])
              emit(['eval-default-callable', ['closure-choice', id(cond.left), value(cond.right)[1],
                id(expr.whenTrue), id(expr.whenFalse)], n])
              continue
            }
            if (namespaceGraph && lexical === ts.NodeFlags.Const && ts.isArrowFunction(initializer)) {
              const inner = initializer.body, parameter = initializer.parameters[0]
              const asyncBody = ts.isArrowFunction(inner) && inner.modifiers?.length === 1 &&
                inner.modifiers[0].kind === ts.SyntaxKind.AsyncKeyword && ts.isBlock(inner.body) &&
                [2, 3, 4, 5, 6, 8].includes(inner.body.statements.length)
              const statements = asyncBody ? inner.body.statements : []
              const stagedBody = statements.length >= 6
              const ret = statements.at(-1)
              const returnExpr = ret && ts.isReturnStatement(ret) && ret.expression
              const factoryArg = parameter && ts.isIdentifier(parameter.name) && parameter.name.text
              const innerArg = asyncBody && inner.parameters[0] && ts.isIdentifier(inner.parameters[0].name) && inner.parameters[0].name.text
              const iterationCapture = returnExpr && ts.isBinaryExpression(returnExpr) &&
                returnExpr.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken ?
                (closureIterationCapture(statements, innerArg, factoryArg, returnExpr.right) ??
                  closureIterationPair(statements, innerArg, factoryArg, returnExpr.right)) : null
              const loop = iterationCapture ? { reply: iterationCapture[2] } :
                statements.length === 3 && (closureLoopParts(statements[1]) ?? closureCleanupParts(statements[1]))
              const explicitReturn = statements.length === 2 && ts.isTryStatement(statements[1])
              const localBody = stagedBody || [3, 4, 5].includes(statements.length)
              const preAwait = localBody && ts.isVariableStatement(statements[0]) &&
                Boolean(statements[0].declarationList.flags & ts.NodeFlags.Let)
              const awaitStatement = statements[stagedBody ? statements.length - 3 : preAwait ? 1 : 0], returnStatement = statements[statements.length - 1]
              const decl = awaitStatement && ts.isVariableStatement(awaitStatement) && !awaitStatement.modifiers?.length &&
                awaitStatement.declarationList.flags & ts.NodeFlags.Const && awaitStatement.declarationList.declarations.length === 1 &&
                awaitStatement.declarationList.declarations[0]
              const replyName = loop ? loop.reply : decl && ts.isIdentifier(decl.name) && !decl.type && !decl.exclamationToken &&
                closureArgumentName(decl.name.text) && decl.name.text
              const awaited = awaitStatement && (ts.isExpressionStatement(awaitStatement) ? awaitStatement.expression :
                replyName && decl.initializer)
              const pause = awaited && ts.isAwaitExpression(awaited) && awaited.expression
              const outcome = loop ? 1 : pause && ts.isCallExpression(pause) && !pause.questionDotToken && !pause.typeArguments &&
                ts.isIdentifier(pause.expression) && pause.expression.text === 'pause' && pause.arguments.length === 1 &&
                ts.isNumericLiteral(pause.arguments[0]) && [0, 1].includes(Number(pause.arguments[0].text)) ?
                Number(pause.arguments[0].text) : null
              const stages = stagedBody ? Array.from({ length: (statements.length - 4) / 2 },
                (_, index) => boundIntermediateAwait(statements[index * 2 + 1])) : []
              const result = asyncBody ? ts.isReturnStatement(returnStatement) && returnStatement.expression : inner?.body
              const formal = ts.isArrowFunction(inner) && inner.parameters[0]
              const hasFormal = asyncBody && formal && ts.isIdentifier(formal.name) && closureArgumentName(formal.name.text) &&
                !formal.dotDotDotToken && !formal.type && !formal.questionToken && !formal.initializer && !formal.modifiers?.length &&
                formal.name.text !== parameter?.name.text && (explicitReturn || result && ts.isBinaryExpression(result))
              if (explicitReturn) {
                const candidate = hasFormal && (statements[1].catchClause ?
                  closureCatchReturn(statements, formal.name.text, parameter?.name.text) :
                  (closureCleanupReturn(statements, formal.name.text, parameter?.name.text) ??
                    closureNestedFinally(statements, formal.name.text, parameter?.name.text)))
                check(candidate && isClosureDelta(candidate) && !initializer.modifiers?.length && !initializer.type &&
                  !initializer.typeParameters && !modifiers.length && initializer.parameters.length === 1 &&
                  ts.isIdentifier(parameter.name) && !parameter.dotDotDotToken && !parameter.type && !parameter.questionToken &&
                  !parameter.initializer && !parameter.modifiers?.length && !['pause', 'eval', 'arguments'].includes(parameter.name.text) &&
                  inner.parameters.length === 1 && !inner.type && !inner.typeParameters, 'Expected bounded returning cleanup')
                factories.add(n)
                bindings.push([n, false, false])
                emit(['eval-default-callable', ['factory-create', id(parameter.name), candidate, 1], n])
                continue
              }
              // One actual nested allocation, lexically scoped to the resumed
              // invocation. No raw executable body is stored in the plan.
              if (hasFormal && replyName && [3, 4].includes(statements.length) && outcome === 1 &&
                  ts.isBinaryExpression(result) && result.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken &&
                  ts.isIdentifier(result.left) && result.left.text === parameter.name.text) {
                const nested = statements[1]
                const d = ts.isVariableStatement(nested) && !nested.modifiers?.length &&
                  nested.declarationList.flags & ts.NodeFlags.Const && nested.declarationList.declarations.length === 1 &&
                  nested.declarationList.declarations[0]
                const arrow = d && d.initializer, sum = statements.length === 4 && result.right
                const second = sum && ts.isBinaryExpression(sum) && sum.operatorToken.kind === ts.SyntaxKind.PlusToken &&
                  ts.isIdentifier(sum.right) && boundIntermediateAwait(statements[2])
                const call = second ? sum.left : result.right
                if (d && ts.isIdentifier(d.name) && !d.type && !d.exclamationToken && arrow && ts.isArrowFunction(arrow) &&
                    !arrow.modifiers?.length && !arrow.parameters.length && !arrow.type && !arrow.typeParameters &&
                    ts.isIdentifier(arrow.body) && arrow.body.text === replyName &&
                    ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments && !call.arguments.length &&
                    ts.isIdentifier(call.expression) && call.expression.text === d.name.text) {
                  const candidate = second && second === sum.right.text ?
                    ['retained-reply-call', formal.name.text, replyName, d.name.text, second] :
                    statements.length === 3 && ['nested-reply-call', formal.name.text, replyName, d.name.text]
                  check(isClosureDelta(candidate) && !candidate.slice(1).includes(parameter.name.text) &&
                    !initializer.modifiers?.length && !initializer.type && !initializer.typeParameters && !modifiers.length &&
                    initializer.parameters.length === 1 && !parameter.dotDotDotToken && !parameter.type && !parameter.questionToken &&
                    !parameter.initializer && !parameter.modifiers?.length && !['pause', 'eval', 'arguments'].includes(parameter.name.text) &&
                    inner.parameters.length === 1 && !inner.type && !inner.typeParameters, 'Expected bounded nested reply callable')
                  factories.add(n)
                  bindings.push([n, false, false])
                  emit(['eval-default-callable', ['factory-create', id(parameter.name), candidate, 1], n])
                  continue
                }
              }
              const legacyDelta = hasFormal && !localBody &&
                (!replyName ? ts.isIdentifier(result.right) && result.right.text === formal.name.text :
                  replyName !== formal.name.text && replyName !== parameter.name.text && ts.isBinaryExpression(result.right) &&
                  result.right.operatorToken.kind === ts.SyntaxKind.PlusToken &&
                  ts.isIdentifier(result.right.left) && result.right.left.text === formal.name.text &&
                  ts.isIdentifier(result.right.right) && result.right.right.text === replyName)
              const candidate = hasFormal && (!stagedBody || stages.every(Boolean) && preAwait && outcome === 1) && replyName && replyName !== formal.name.text && replyName !== parameter.name.text &&
                (localBody ? iterationCapture ?? closureLocalProgram(statements, formal.name.text, replyName, parameter.name.text, result.right, preAwait, stages) :
                  ['numeric-expression', formal.name.text, replyName, closureNumericTree(result.right, formal.name.text, replyName)])
              const expressionDelta = candidate && isClosureDelta(candidate) ? candidate : null
              const argumentDelta = legacyDelta || expressionDelta
              const addition = result && ts.isBinaryExpression(result) &&
                result.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken &&
                ts.isIdentifier(result.left) && result.left.text === parameter?.name.text && (!localBody && !replyName && ts.isNumericLiteral(result.right) || argumentDelta)
              const plain = (arrow) => !arrow.modifiers?.length && !arrow.type && !arrow.typeParameters
              check(plain(initializer) && !modifiers.length && initializer.parameters.length === 1 &&
                !parameter.dotDotDotToken && !parameter.type && !parameter.questionToken && !parameter.initializer &&
                !parameter.modifiers?.length && ts.isIdentifier(parameter.name) && ts.isArrowFunction(inner) &&
                (inner.parameters.length === 0 || inner.parameters.length === 1 && argumentDelta) && (asyncBody ? !['pause', 'eval', 'arguments'].includes(parameter.name.text) && outcome !== null && addition && !inner.type && !inner.typeParameters :
                  plain(inner) && (addition || ts.isIdentifier(inner.body) && inner.body.text === parameter.name.text)), 'Expected bounded lexical factory')
              factories.add(n)
              bindings.push([n, false, false])
              emit(['eval-default-callable', addition ?
                ['factory-create', id(parameter.name), argumentDelta ? (legacyDelta ? (replyName ? ['argument-reply', formal.name.text, replyName] : ['argument', formal.name.text]) : expressionDelta) : value(result.right)[1], ...(asyncBody ? [outcome] : [])] :
                ['factory-create', id(parameter.name)], n])
              continue
            }
            if (namespaceGraph && lexical === ts.NodeFlags.Const && ts.isCallExpression(initializer) &&
                ts.isIdentifier(initializer.expression) && factories.has(initializer.expression.text)) {
              check(!initializer.questionDotToken && !initializer.typeArguments && initializer.arguments.length === 1 &&
                ts.isNumericLiteral(initializer.arguments[0]), 'Expected bounded numeric factory argument')
              bindings.push([n, false, modifiers.length !== 0])
              emit(['eval-default-callable', ['factory-call', initializer.expression.text, value(initializer.arguments[0])[1]], n])
              continue
            }
            bindings.push([n, lexical === ts.NodeFlags.Let, modifiers.length !== 0])
            emit(['init', n, value(initializer, namespaces, dynamic, namespaceExports, quotedNamespaceExports, jsonAliases, namespaceGraph)])
          }
        }
      } else if (namespaceReflection && ts.isTryStatement(stmt)) {
        emit(namespaceWriteCatch(stmt))
      } else if (dynamic === 'intrinsic-branches' && ts.isThrowStatement(stmt)) {
        const error=stmt.expression
        check(error&&ts.isNewExpression(error)&&ts.isIdentifier(error.expression)&&error.expression.text==='Error'&&
          !error.typeArguments?.length&&error.arguments?.length===1&&ts.isStringLiteral(error.arguments[0])&&
          /^[A-Za-z0-9 ]{1,48}$/.test(error.arguments[0].text),'Expected bounded intrinsic evaluation error')
        emit(['module-source-error', error.arguments[0].text])
      } else {
        check(ts.isExpressionStatement(stmt))
        const e = stmt.expression
        if(intrinsicDeferredDag&&ts.isAwaitExpression(e)){
          emit(['promise-chain-await',...boundIntrinsicChain(e.expression,deferredCondensation&&intrinsicChainUsesAdoption(e.expression))])
          continue
        }
        if(dynamic==='intrinsic-branches'&&ts.isAwaitExpression(e)){
          const [ok,seed]=boundIntrinsic(e.expression)
          check(ok,'Expected fulfilled intrinsic target await')
          emit(['promise-await',ok,seed])
          continue
        }
        if ((asyncDag || dynamic === 'queued' || dynamic === 'caught' || dynamic === 'joined' || dynamic === 'branches') && ts.isAwaitExpression(e)) {
          let call = e.expression
          if (asyncDag === 'fixture-pending-groups-scc' || asyncDag === 'fixture-pending-overlap-rejection-scc') {
            emit(['pending-group-await', id(call)])
            continue
          }
          const pendingAny = asyncDag === 'fixture-pending-any-scc'
          const pendingAll = asyncDag === 'fixture-pending-all-scc'
          const pendingAllSettled = asyncDag === 'fixture-pending-all-settled-scc'
          const pendingBounded = asyncDag === 'fixture-pending-bounded-scc' || asyncDag === 'fixture-pending-sequence-scc'
          if (pendingBounded || pendingAllSettled || pendingAll || pendingAny || asyncDag === 'fixture-pending-race-scc') {
            const callee = call.expression
            check(ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments &&
              ts.isPropertyAccessExpression(callee) && !callee.questionDotToken && (pendingBounded ? settledAggregateOpcode(callee.name.text) !== null :
                callee.name.text === (pendingAllSettled ? 'allSettled' : pendingAll ? 'all' : pendingAny ? 'any' : 'race')) &&
              ts.isIdentifier(callee.expression) && callee.expression.text === 'Promise' &&
              call.arguments.length === 1 && ts.isArrayLiteralExpression(call.arguments[0]) &&
              (pendingBounded ? call.arguments[0].elements.length >= 1 && call.arguments[0].elements.length <= 4 :
                call.arguments[0].elements.length === 2), 'Expected bounded fixture pending inputs')
            check(call.arguments[0].elements.every((node, index) => ts.isCallExpression(node) &&
              !node.questionDotToken && !node.typeArguments && ts.isIdentifier(node.expression) &&
              node.expression.text === 'pending' && node.arguments.length === 1 &&
              ts.isNumericLiteral(node.arguments[0]) && Number(node.arguments[0].text) === index),
              'Expected pending(0) and pending(1) fixtures in input order')
            emit(pendingBounded ? ['promise-pending-bounded-await', callee.name.text, call.arguments[0].elements.length] : [pendingAllSettled ? 'promise-pending-all-settled-await' : pendingAll ? 'promise-pending-all-await' : pendingAny ? 'promise-pending-any-await' : 'promise-pending-race-await'])
            continue
          }
          const race = asyncDag === 'intrinsic-race-scc'
          const allSettled = asyncDag === 'intrinsic-all-settled-scc'
          const any = asyncDag === 'intrinsic-any-scc'
          if (any || allSettled || race || asyncDag === 'intrinsic-all-scc') {
            function intrinsicCall(node, methods) {
              const callee = node.expression
              check(ts.isCallExpression(node) && !node.questionDotToken && !node.typeArguments &&
                ts.isPropertyAccessExpression(callee) && !callee.questionDotToken &&
                ts.isIdentifier(callee.expression) && callee.expression.text === 'Promise' &&
                methods.includes(callee.name.text) && node.arguments.length === 1,
              'Expected bounded pristine intrinsic Promise call')
              return callee.name.text
            }
            const mode = intrinsicCall(call, [any ? 'any' : allSettled ? 'allSettled' : race ? 'race' : 'all'])
            const values = call.arguments[0]
            check(ts.isArrayLiteralExpression(values) && values.elements.length === 2, 'Expected exactly two Promise.all inputs')
            const inputs = values.elements.map((element) => {
              const method = intrinsicCall(element, ['resolve', 'reject'])
              const value = element.arguments[0]
              check(ts.isNumericLiteral(value) && number(Number(value.text)), 'Expected bounded integer Promise.all input')
              return [method === 'resolve', Number(value.text)]
            })
            check(isTwoSettledScalarInputs(inputs, any || allSettled), 'At most one Promise.all input may reject')
            emit([settledAggregateOpcode(mode), inputs])
            continue
          }
          let increment, handlers, stages, finalizer
          if (asyncDag === 'intrinsic-finally-scc') {
            const member = call.expression
            check(ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments &&
              ts.isPropertyAccessExpression(member) && !member.questionDotToken && member.name.text === 'finally' &&
              call.arguments.length === 1, 'Expected direct intrinsic Promise.finally')
            const arrow = call.arguments[0]
            check(ts.isArrowFunction(arrow) && !arrow.modifiers?.length && !arrow.typeParameters?.length &&
              !arrow.type && arrow.parameters.length === 0, 'Expected a bounded nullary finalizer')
            const body = arrow.body
            const throws = ts.isBlock(body) && body.statements.length === 1 && ts.isThrowStatement(body.statements[0])
            const value = throws ? body.statements[0].expression : body
            check(ts.isNumericLiteral(value) && number(Number(value.text)), 'Expected literal cleanup result or throw')
            finalizer = [throws ? 'throw' : 'cleanup', Number(value.text)]
            call = member.expression
          }
          if (intrinsicSiblings) {
            const owesAdoption = intrinsicChainUsesAdoption(call)
            const [fulfilled, seed, stages] = boundIntrinsicChain(call, owesAdoption)
            emit(['promise-chain-await', fulfilled, seed, stages])
            continue
          }
          const adoptingOutcome = asyncDag === 'intrinsic-adoption-outcome-scc'
          const adopting = adoptingOutcome || asyncDag === 'intrinsic-adoption-scc'
          const boundedChain = adopting || asyncDag === 'intrinsic-bounded-chain-scc'
          const chain = boundedChain || asyncDag === 'intrinsic-chain-scc'
          const branch = chain || asyncDag === 'intrinsic-branch-scc'
          if (asyncDag === 'intrinsic-then-scc' || branch) {
            const parseReaction = (arrow) => parseScalarReaction(arrow, branch, adopting, adoptingOutcome)
            function readStage() {
              const then = call.expression
              check(ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments &&
                ts.isPropertyAccessExpression(then) && !then.questionDotToken && then.name.text === 'then' &&
                (chain ? call.arguments.length === 1 || call.arguments.length === 2 :
                  call.arguments.length === (branch ? 2 : 1)), 'Expected bounded intrinsic Promise reaction')
              const parsed = call.arguments.map(parseReaction)
              call = then.expression
              return [parsed[0], parsed[1] ?? null]
            }
            const outer = readStage()
            if (boundedChain) {
              stages = [outer]
              while (ts.isCallExpression(call) && ts.isPropertyAccessExpression(call.expression) &&
                call.expression.name.text === 'then') {
                check(stages.length < maxIntrinsicReactionStages, 'Exceeded intrinsic chain stage bound')
                stages.unshift(readStage())
              }
            } else if (chain) stages = [readStage(), outer]
            else if (branch) handlers = outer
            else increment = outer[0][1]
          }
          if (asyncDag === 'intrinsic-promise-scc' || finalizer || stages || handlers || increment !== undefined) {
            const callee = call.expression
            check(ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments &&
              ts.isPropertyAccessExpression(callee) && !callee.questionDotToken &&
              ts.isIdentifier(callee.expression) && callee.expression.text === 'Promise' &&
              ['resolve', 'reject'].includes(callee.name.text) && call.arguments.length === 1 &&
              ts.isNumericLiteral(call.arguments[0]) && number(Number(call.arguments[0].text)),
            'Expected intrinsic Promise.resolve/reject with a bounded integer literal')
            const seed = Number(call.arguments[0].text), fulfilled = callee.name.text === 'resolve'
            emit(finalizer ? ['promise-finally-await', fulfilled, seed, finalizer] : stages ? ['promise-chain-await', fulfilled, seed, stages] : handlers ? ['promise-branch-await', fulfilled, seed, ...handlers] : increment === undefined ? ['promise-await', fulfilled, seed] : ['promise-then-await', fulfilled, seed, increment])
            continue
          }
          check(ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments &&
            kind(call.expression, 'Identifier') && call.expression.text === 'pause' && call.arguments.length === 1)
          const operand = value(call.arguments[0])
          check(operand[0] === 'number' && (operand[1] === 0 || operand[1] === 1), 'Invalid pause outcome')
          emit(['pause', operand[1]])
        } else if (ts.isBinaryExpression(e) && kind(e.operatorToken, 'EqualsToken')) {
          if (namespaceGraph && ts.isAwaitExpression(e.right)) {
            const call = e.right.expression
            check(ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments && call.arguments.length <= 1 && call.arguments.every(ts.isNumericLiteral) &&
              ts.isIdentifier(call.expression), 'Expected owned bounded awaited closure call')
            emit(['async-closure-write', id(e.left), id(call.expression), ...call.arguments.map(arg => value(arg)[1])])
          } else if (defaultCallable && ts.isArrowFunction(e.right)) {
            const arrow = e.right
            check(!arrow.modifiers?.length && !arrow.type && !arrow.typeParameters && arrow.parameters.length === 0 &&
              kind(arrow.body, 'NumericLiteral'), 'Expected bounded assigned arrow callable')
            emit(['write-default-callable', id(e.left), value(arrow.body)[1]])
          } else if (['intrinsic-bind-projection-scc', 'intrinsic-bind-status-scc'].includes(asyncDag) && isBindingProjectionExpression(e.right)) {
            emit(['promise-bind-projection-await', 'write', id(e.left), ...boundAggregateProjection(e.right, asyncDag === 'intrinsic-bind-status-scc')])
          } else if ((asyncDag === 'intrinsic-bind-null-scc' || asyncDag === 'intrinsic-bind-scc' || asyncDag === 'intrinsic-bind-chain-scc' || asyncDag === 'intrinsic-bind-adoption-scc' ) && ts.isAwaitExpression(e.right)) {
            emit(!['intrinsic-bind-scc', 'intrinsic-bind-null-scc'].includes(asyncDag) ? ['promise-bind-chain-await', 'write', id(e.left), ...boundIntrinsicChain(e.right.expression, asyncDag === 'intrinsic-bind-adoption-scc')] :
              ['promise-bind-await', 'write', id(e.left), ...boundIntrinsic(e.right.expression, asyncDag === 'intrinsic-bind-null-scc')])
          } else emit(['write', id(e.left), value(e.right, namespaces, dynamic, namespaceExports, quotedNamespaceExports, jsonAliases, namespaceGraph)])
        } else {
          check(ts.isCallExpression(e) && kind(e.expression, 'Identifier') && e.expression.text === 'observe' &&
            !e.questionDotToken && !e.typeArguments && e.arguments.length === 1)
          const operand = e.arguments[0]
          if (defaultCallable && !namespaceGraph && ts.isCallExpression(operand)) {
            check(!operand.questionDotToken && !operand.typeArguments && operand.arguments.length === 0,
              'Expected direct nullary default call')
            if (namespaceCallable && !ts.isIdentifier(operand.expression)) {
              emit(['observe', ['call-namespace-default', namespacePath(operand.expression, true)]])
            } else emit(['observe', ['call-default', id(operand.expression)]])
            continue
          }
          emit(['observe', (importMeta && importMetaObservation(e.arguments[0])) || ((namespaceReflection || quotedNamespaceExports === 'unicode') && namespaceKeysObservation(e.arguments[0])) ||
            value(e.arguments[0], namespaces, dynamic, namespaceExports, quotedNamespaceExports, jsonAliases, namespaceGraph)])
        }
      }
    }
    return { url, imports, bindings, steps, ...(reexports ? { exports, requests } : {}), ...(namespaces ? { namespaceImports } : {}), ...(sourceRequests ? { effectImports } : {}) }
  })
  const format = computedAggregate ? computedAggregateGraphFormat : computedAll ? computedAllGraphFormat : ownedNestedThenable ? ownedNestedThenableGraphFormat : ownedThenProperty ? ownedThenPropertyGraphFormat : ownedThenable ? ownedThenableGraphFormat : intrinsicCondensation ? intrinsicCondensationGraphFormat : intrinsicDependencyDag ? intrinsicDependencyDagGraphFormat : competingSiblings ? intrinsicCompetingSiblingsGraphFormat : intrinsicSiblings ? intrinsicSiblingsGraphFormat : namespaceGraph ? namespaceGraphFormatV2 : namespaceAsync ? namespaceAsyncGraphFormat : namespaceCallable ? namespaceCallableGraphFormat : defaultCallable ? defaultCallableGraphFormat : importMeta ? importMetaGraphFormat : namespaceReflection ? namespaceReflectionGraphFormat : quotedNamespaceExports === 'unicode' ? unicodeNamespaceExportsGraphFormat : quotedNamespaceExports ? quotedNamespaceExportsGraphFormat : namespaceExports ? namespaceExportsGraphFormat : dynamic === 'blocked' ? dynamicBlockedGraphFormat : eagerDeferredIntrinsic ? dynamicEagerDeferredIntrinsicGraphFormat : deferredCondensation ? dynamicIntrinsicCondensationGraphFormat : sharedIntrinsicDag ? dynamicSharedIntrinsicDagGraphFormat : intrinsicDeferredDag ? dynamicIntrinsicDagGraphFormat : dynamic === 'intrinsic-branches' ? dynamicIntrinsicBranchesGraphFormat : dynamic === 'branches' ? dynamicBranchGraphFormat : dynamic === 'joined' ? dynamicJoinGraphFormat : dynamic === 'caught' ? dynamicCatchGraphFormat : dynamic ? dynamicGraphFormat : sourceRequests ? explicitRequestsGraphFormat : namespaces
    ? (asyncDag === 'fixture-pending-overlap-rejection-scc' ? pendingOverlapRejectionGraphFormat : asyncDag === 'fixture-pending-groups-scc' ? pendingGroupsGraphFormat : asyncDag === 'fixture-pending-sequence-scc' ? pendingSequenceGraphFormat : asyncDag === 'fixture-pending-bounded-scc' ? pendingBoundedGraphFormat : asyncDag === 'fixture-pending-all-settled-scc' ? pendingAllSettledGraphFormat : asyncDag === 'fixture-pending-all-scc' ? pendingAllGraphFormat : asyncDag === 'fixture-pending-any-scc' ? pendingAnyGraphFormat : asyncDag === 'fixture-pending-race-scc' ? pendingRaceGraphFormat : asyncDag === 'intrinsic-any-scc' ? intrinsicAnyGraphFormat : asyncDag === 'intrinsic-all-settled-scc' ? intrinsicAllSettledGraphFormat : asyncDag === 'intrinsic-race-scc' ? intrinsicRaceGraphFormat : asyncDag === 'intrinsic-all-scc' ? intrinsicAllGraphFormat : asyncDag === 'intrinsic-finally-scc' ? intrinsicFinallyGraphFormat : asyncDag === 'intrinsic-adoption-outcome-scc' ? adoptingOutcomeGraphFormat : asyncDag === 'intrinsic-adoption-scc' ? adoptingChainGraphFormat : asyncDag === 'intrinsic-bounded-chain-scc' ? boundedChainGraphFormat : asyncDag === 'intrinsic-chain-scc' ? intrinsicChainGraphFormat : asyncDag === 'intrinsic-branch-scc' ? intrinsicBranchGraphFormat : asyncDag === 'intrinsic-then-scc' ? intrinsicThenGraphFormat : asyncDag === 'intrinsic-bind-status-scc' ? intrinsicBindStatusGraphFormat : asyncDag === 'intrinsic-bind-projection-scc' ? intrinsicBindProjectionGraphFormat : asyncDag === 'intrinsic-bind-adoption-scc' ? intrinsicBindAdoptionGraphFormat : asyncDag === 'intrinsic-bind-chain-scc' ? intrinsicBindChainGraphFormat : asyncDag === 'intrinsic-bind-null-scc' ? intrinsicBindNullGraphFormat : asyncDag === 'intrinsic-bind-scc' ? intrinsicBindGraphFormat : asyncDag === 'intrinsic-promise-scc' ? intrinsicPromiseGraphFormat : asyncDag === 'async-open-dependent-scc' ? asyncOpenDependentSccGraphFormat : asyncDag === 'async-open-dag-scc' ? asyncOpenDagSccGraphFormat : asyncDag === 'async-open-sibling-scc' ? asyncOpenSiblingSccGraphFormat : asyncDag === 'async-open-two-scc' ? asyncOpenTwoSccGraphFormat : asyncDag === 'async-open-scc' ? asyncOpenSccGraphFormat : asyncDag === 'closed-scc' ? structuralSccGraphFormat : asyncDag === 'figure-eight-cycle' ? figureEightGraphFormat : asyncDag === 'two-chord-cycle' ? twoChordGraphFormat : asyncDag === 'parallel-chord-cycle' ? parallelChordGraphFormat : asyncDag === 'chord-cycle' ? chordGraphFormat : asyncDag === 'ring-cycle' ? ringCycleGraphFormat : asyncDag === 'paired-cycle' ? pairedCycleGraphFormat : asyncDag ? asyncNamespaceGraphFormat : namespaceGraphFormat)
    : reexports ? reexportGraphFormat
      : asyncDag === 'queued' ? queuedGraphFormat
        : asyncDag ? asyncGraphFormat : staticGraphFormat
  const plan = { format, entry, modules, ...(sourceSites ? { sourceSites: reportedSourceSites } : {}),
    ...(jsonModules.length || jsonImports.length ?
    { host: { policy: linkedJsonNamespacePolicy, modules: jsonModules, imports: jsonImports } } : {}) }
  link(plan)
  return plan
}

const tuple = (a, len) => Array.isArray(a) && a.length === len
const bounded = (a) => Array.isArray(a) && a.length <= 128
function link(plan) {
  const cursorResume=plan?.format===cursorGraphFormat
  const asyncFromSync=plan?.format===asyncFromSyncGraphFormat
  const asyncIterator=asyncFromSync||plan?.format===asyncIteratorGraphFormat
  if(asyncIterator)check(describeOwnedAsyncIterator(plan.entry,plan.modules,false,asyncFromSync),'Invalid bounded owned async iterator')
  const resumableIterator=plan?.format===resumableIteratorGraphFormat
  if(resumableIterator)check(describeResumableIterator(plan.entry,plan.modules),'Invalid bounded resumable owned iterator')
  const loopExact=plan?.format===loopUnionCatchGraphFormat?'union':plan?.format===loopSymbolCatchGraphFormat?'symbol':plan?.format===loopRecordCatchGraphFormat?'record':plan?.format===loopGroundCatchGraphFormat?'ground':plan?.format===loopSpecialCatchGraphFormat?'special':plan?.format===loopExactCatchGraphFormat
  const loopMixed=loopExact||plan?.format===loopMixedCatchGraphFormat
  const loopOwnedError=loopMixed||plan?.format===loopOwnedErrorGraphFormat
  const loopAwaitCatch=loopOwnedError||plan?.format===loopAwaitCatchFinallyGraphFormat
  const loopCatch=loopAwaitCatch||plan?.format===loopCatchFinallyGraphFormat
  const loopAwaitInner=plan?.format===loopDoubleAwaitFinallyGraphFormat
  const loopNestedCleanup=loopAwaitInner||plan?.format===loopNestedFinallyGraphFormat
  const loopAwaitCleanup=loopCatch||loopNestedCleanup||plan?.format===loopAwaitFinallyGraphFormat
  const loopCleanup=loopAwaitCleanup||plan?.format===loopFinallyGraphFormat
  const loopResume=loopCleanup||plan?.format===loopGraphFormat
  if(loopResume)check(describeOwnedResumableForOf(plan.entry,plan.modules,false,loopCleanup,loopAwaitCleanup,loopNestedCleanup,loopAwaitInner,loopCatch,loopAwaitCatch,loopOwnedError,loopMixed,loopExact),'Invalid bounded owned async for-of')
  if(cursorResume)check(describeOwnedArrayContinuation(plan.entry,plan.modules),'Invalid bounded owned array continuation')
  const ownedLocalComposition=plan?.format===ownedLocalClassArrayCompositionGraphFormat
  const importedConstructor=plan?.format===ownedImportedConstructorGraphFormat
  const ownedResume=plan?.format===ownedMultiResumeClassArrayGraphFormat?2:plan?.format===ownedResumableClassArrayGraphFormat?1:0
  const ownedIntrinsicComposition=importedConstructor||plan?.format===ownedIntrinsicClassArrayCompositionGraphFormat
  const ownedComposition=ownedResume||ownedIntrinsicComposition||ownedLocalComposition||plan?.format===ownedClassArrayCompositionGraphFormat
  if(ownedComposition)check((ownedIntrinsicComposition?describeOwnedIntrinsicClassArrayComposition:ownedLocalComposition||ownedResume?describeOwnedLocalClassArrayComposition:describeOwnedClassArrayComposition)
    (plan.entry,plan.modules,false,ownedResume?null:importedConstructor,false,ownedResume),'Invalid bounded owned class/array composition')

  const ownedDerivedPrivate = plan?.format === ownedRecordDerivedPrivateGraphFormat
  const ownedSuperMethods = ownedDerivedPrivate || plan?.format === ownedRecordSuperGraphFormat
  const ownedDerived = ownedSuperMethods || plan?.format === ownedRecordDerivedGraphFormat
  const ownedPrivate = ownedDerivedPrivate || plan?.format === ownedRecordPrivateGraphFormat
  const ownedClasses = ownedComposition || ownedPrivate || ownedDerived || plan?.format === ownedRecordClassGraphFormat
  const ownedUpdates = plan?.format === ownedRecordUpdateGraphFormat
  const ownedIntegrity = plan?.format === ownedRecordIntegrityGraphFormat
  const ownedQueuedAsyncTapes = plan?.format === ownedQueuedAsyncTapesGraphFormat
  const ownedQueuedAsync = ownedQueuedAsyncTapes || plan?.format === ownedQueuedAsyncGraphFormat
  const ownedAsyncCompletion = ownedQueuedAsync || plan?.format === ownedAsyncCompletionGraphFormat
  const ownedAsyncGenerator = ownedAsyncCompletion || plan?.format === ownedAsyncGeneratorGraphFormat
  const ownedGeneratorDirect = ownedAsyncGenerator || plan?.format === ownedGeneratorDirectGraphFormat
  const ownedGenerator = ownedGeneratorDirect || plan?.format === ownedGeneratorIteratorGraphFormat
  const ownedCustomIterator = ownedGenerator || plan?.format === ownedIteratorGraphFormat
  const ownedIteration = ownedCustomIterator || plan?.format === ownedArrayForOfGraphFormat
  const ownedBinding = ownedIteration || plan?.format === ownedRecordArrayBindingGraphFormat
  const ownedDefaults = ownedComposition || ownedBinding || plan?.format === ownedRecordArrayDefaultsGraphFormat
  const ownedSpread = ownedDefaults || plan?.format === ownedRecordArraySpreadGraphFormat
  const ownedArrays = loopResume || cursorResume || ownedSpread || plan?.format === ownedRecordArrayGraphFormat
  const ownedDescriptors = ownedArrays || ownedIntegrity || plan?.format === ownedRecordDescriptorGraphFormat
  const ownedOwnKeys = ownedDescriptors || plan?.format === ownedRecordOwnKeysGraphFormat
  const ownedKeys = ownedOwnKeys || plan?.format === ownedRecordKeyGraphFormat
  const ownedSetters = ownedKeys || ownedClasses || ownedUpdates || plan?.format === ownedRecordSetterGraphFormat
  const ownedAccessors = ownedSetters || plan?.format === ownedRecordAccessorGraphFormat
  const ownedPrototypes = ownedAccessors || plan?.format === ownedRecordPrototypeGraphFormat
  const ownedArguments = ownedPrototypes || plan?.format === ownedRecordArgumentGraphFormat
  const ownedMethods = ownedArguments || plan?.format === ownedRecordMethodGraphFormat
  const ownedOrdinary = ownedMethods || plan?.format === ownedRecordOrdinaryGraphFormat
  const ownedCallables = ownedOrdinary || plan?.format === ownedRecordCallableGraphFormat
  const ownedNested = ownedCallables || plan?.format === ownedRecordNestedGraphFormat
  const ownedAliases = ownedNested || plan?.format === ownedRecordAliasGraphFormat
  const ownedRecords = asyncIterator || resumableIterator || loopResume || cursorResume || ownedAliases || plan?.format === ownedRecordGraphFormat
  const bindingName = ownedRecords ? n => ownedRecordName(n) && (!ownedAsyncGenerator || n !== 'Promise') && (!ownedKeys || n !== 'Symbol') && (!ownedOwnKeys || n !== 'Reflect') && (!ownedDescriptors || n !== 'Object') : name
  const competingSiblings = plan?.format === intrinsicCompetingSiblingsGraphFormat
  const intrinsicCondensation = plan?.format === intrinsicCondensationGraphFormat
  const ownedThenProperty=plan?.format===ownedThenPropertyGraphFormat
  const ownedNestedThenable=plan?.format===ownedNestedThenableGraphFormat
  const ownedThenable=ownedNestedThenable||ownedThenProperty||plan?.format===ownedThenableGraphFormat
  const computedAggregate=plan?.format===computedAggregateGraphFormat
  const computedAll=plan?.format===computedAllGraphFormat
  const intrinsicDependencyDag = computedAggregate || computedAll || ownedThenable || intrinsicCondensation || plan?.format === intrinsicDependencyDagGraphFormat
  const intrinsicSiblings = intrinsicDependencyDag || competingSiblings || plan?.format === intrinsicSiblingsGraphFormat
  const namespaceGraph = plan?.format === namespaceGraphFormatV2
  const unicode = namespaceGraph || plan?.format === unicodeNamespaceExportsGraphFormat
  const namespaceCallable = plan?.format === namespaceCallableGraphFormat
  const namespaceAsync = namespaceGraph || plan?.format === namespaceAsyncGraphFormat
  const quoted = namespaceAsync || namespaceCallable || unicode || plan?.format === quotedNamespaceExportsGraphFormat
  const namespaceExports = quoted || plan?.format === namespaceExportsGraphFormat
  const sharedIntrinsicDag=plan?.format===dynamicSharedIntrinsicDagGraphFormat
  const deferredCondensation=plan?.format===dynamicIntrinsicCondensationGraphFormat
  const eagerDeferredIntrinsic=plan?.format===dynamicEagerDeferredIntrinsicGraphFormat
  const intrinsicDynamicDag=eagerDeferredIntrinsic||deferredCondensation||sharedIntrinsicDag||plan?.format===dynamicIntrinsicDagGraphFormat
  const intrinsicDynamic = intrinsicDynamicDag || plan?.format === dynamicIntrinsicBranchesGraphFormat
  const dynamic = intrinsicDynamic || plan?.format === dynamicGraphFormat || plan?.format === dynamicCatchGraphFormat || plan?.format === dynamicJoinGraphFormat || plan?.format === dynamicBranchGraphFormat || plan?.format === dynamicBlockedGraphFormat
  const sourceRequests = ownedRecords || intrinsicSiblings || isDefaultCallableFormat(plan?.format) || plan?.format === importMetaGraphFormat || plan?.format === namespaceReflectionGraphFormat || namespaceExports || dynamic || plan?.format === explicitRequestsGraphFormat
  const paired = plan?.format === pairedCycleGraphFormat
  const ring = plan?.format === ringCycleGraphFormat
  const chord = [chordGraphFormat, parallelChordGraphFormat, twoChordGraphFormat, figureEightGraphFormat, structuralSccGraphFormat, asyncOpenSccGraphFormat, asyncOpenTwoSccGraphFormat, asyncOpenSiblingSccGraphFormat, asyncOpenDagSccGraphFormat, asyncOpenDependentSccGraphFormat, intrinsicPromiseGraphFormat, intrinsicBindGraphFormat, intrinsicBindNullGraphFormat, intrinsicBindChainGraphFormat, intrinsicBindAdoptionGraphFormat, intrinsicBindProjectionGraphFormat, intrinsicBindStatusGraphFormat, intrinsicThenGraphFormat, intrinsicBranchGraphFormat, intrinsicChainGraphFormat, boundedChainGraphFormat, adoptingChainGraphFormat, adoptingOutcomeGraphFormat, intrinsicFinallyGraphFormat, intrinsicAllGraphFormat, intrinsicRaceGraphFormat, intrinsicAllSettledGraphFormat, intrinsicAnyGraphFormat, pendingRaceGraphFormat, pendingAnyGraphFormat, pendingAllGraphFormat, pendingAllSettledGraphFormat, pendingBoundedGraphFormat, pendingSequenceGraphFormat, pendingGroupsGraphFormat, pendingOverlapRejectionGraphFormat].includes(plan?.format)
  const asyncNamespace = intrinsicSiblings || namespaceAsync || paired || ring || chord || plan?.format === asyncNamespaceGraphFormat
  const namespaces = sourceRequests || plan?.format === namespaceReflectionGraphFormat || plan?.format === namespaceGraphFormat || asyncNamespace
  const reexports = namespaces || plan?.format === reexportGraphFormat
  const isExport = ownedRecords ? ownedRecordName : unicode ? unicodeExportName : quoted ? quotedExportName : namespaces ? exportedName : name
  if (intrinsicSiblings || plan?.format === intrinsicBindChainGraphFormat || plan?.format === intrinsicBranchGraphFormat || plan?.format === intrinsicChainGraphFormat || plan?.format === boundedChainGraphFormat || plan?.format === adoptingChainGraphFormat || plan?.format === adoptingOutcomeGraphFormat) {
    check(Array.isArray(plan.modules) && plan.modules.every((m) => Array.isArray(m?.bindings) &&
      m.bindings.every((b) => b?.[0] !== 'undefined') && Array.isArray(m.imports) &&
      m.imports.every((imp) => imp?.[2] !== 'undefined') &&
      Array.isArray(m.namespaceImports) && m.namespaceImports.every((pair) => pair?.[1] !== 'undefined')),
    'Intrinsic handler absence requires unshadowed undefined')
  }
  if (plan?.format === pendingRaceGraphFormat || plan?.format === pendingAnyGraphFormat || plan?.format === pendingAllGraphFormat || plan?.format === pendingAllSettledGraphFormat || plan?.format === pendingBoundedGraphFormat || plan?.format === pendingSequenceGraphFormat || plan?.format === pendingGroupsGraphFormat || plan?.format === pendingOverlapRejectionGraphFormat) {
    check(Array.isArray(plan.modules) && plan.modules.every((m) => Array.isArray(m?.bindings) &&
      m.bindings.every((b) => b?.[0] !== 'pending') && Array.isArray(m.imports) &&
      m.imports.every((imp) => imp?.[2] !== 'pending') && Array.isArray(m.namespaceImports) &&
      m.namespaceImports.every((pair) => pair?.[1] !== 'pending')), 'Pending fixture marker cannot be shadowed')
  }
  const queued = plan?.format === queuedGraphFormat || asyncNamespace
  const asynchronous = queued || plan?.format === asyncGraphFormat
  check((reexports || asynchronous || plan?.format === staticGraphFormat) && path(plan.entry) && Array.isArray(plan.modules) &&
    plan.modules.length > 0 && plan.modules.length <= 16, 'Invalid artifact')
  if(ownedThenable||computedAll||computedAggregate)check(plan.modules.every(m=>bounded(m?.bindings)&&bounded(m.imports)&&bounded(m.namespaceImports)&&
    m.bindings.every(item=>item?.[0]!=='Promise')&&m.imports.every(item=>item?.[2]!=='Promise')&&
    m.namespaceImports.every(item=>item?.[1]!=='Promise')),'Intrinsic computation profile requires unshadowed Promise')
  if(intrinsicDynamic)check(plan.modules.every(m=>bounded(m?.bindings)&&bounded(m.imports)&&
    (!m.namespaceImports||tuple(m.namespaceImports,0))&&
    [...m.bindings,...m.imports.map(item=>[item?.[2]])].every(item=>Array.isArray(item)&&!['Promise','Error'].includes(item[0]))),
    'Intrinsic import profile requires unshadowed Promise and Error and no namespace aliases')
  const graph = new Map(), namespaceRefs = new Map()
  for (const m of plan.modules) {
    check(path(m?.url) && !graph.has(m.url) && bounded(m.imports) && bounded(m.bindings) && bounded(m.steps), 'Invalid module')
    const local = new Map()
    graph.set(m.url, { m, local, aliases: new Map(), explicit: new Map(), stars: [], ns: new Map(), nsSources: new Map(), dynamicAliases: new Map() })
    for (const b of m.bindings) {
      check(tuple(b, 3) && (bindingName(b[0]) || (namespaces && b[0] === 'default' && b[1] === false && b[2] === true)) && typeof b[1] === 'boolean' && typeof b[2] === 'boolean' &&
        !reserved(b[0]) && !local.has(b[0]), 'Invalid or duplicate binding')
      const cell = { mutable: b[1], exported: b[2], initialized: false, value: undefined }
      local.set(b[0], { cell, own: true })
    }
    if(intrinsicDynamic)for(const op of m.steps)if(op?.[0]==='dynamic-import-catch-bound'){
      const binding=local.get(op[1])
      check(tuple(op,3)&&binding?.own&&!binding.cell.mutable&&!binding.cell.importIdentity,'Invalid opaque imported binding')
      binding.cell.importIdentity=true
    }
    if (ownedRecords) for (const op of m.steps) {
      if (op?.[0] === 'owned-generator-instance' || op?.[0] === 'owned-generator-request') {
        const cell = local.get(op[1])?.cell
        check(ownedGeneratorDirect && cell && !cell.ownedRecord && !cell.mutable && !cell.exported,
          'Invalid private generator binding')
        cell.ownedRecord = op[0] === 'owned-generator-instance' ? 'owned-generator-instance' : 'owned-generator-result'
        continue
      }
      if (['owned-async-instance','owned-async-request','owned-async-await'].includes(op?.[0])) {
        const cell=local.get(op[1])?.cell
        check(ownedQueuedAsync&&cell&&!cell.mutable&&!cell.exported&&!cell.ownedRecord,'Invalid private queued generator binding')
        cell.ownedRecord=op[0]==='owned-async-instance'?'owned-async-instance':op[0]==='owned-async-request'?'owned-async-ticket':'owned-generator-result'
        continue
      }
      if (op?.[0] === 'owned-async-generator-def') {
        const cell=local.get(op[1])?.cell
        check(ownedAsyncGenerator && tuple(op,3) && cell?.mutable && !cell.ownedRecord &&
          !cell.exported && validOwnedAsyncGenerator(op[2],ownedAsyncCompletion,ownedQueuedAsync),'Invalid owned intrinsic async generator declaration')
        cell.ownedRecord='owned-async-generator'
        continue
      }
      if (op?.[0] === 'owned-generator-def') {
        const cell = local.get(op[1])?.cell
        check(ownedGenerator && tuple(op, 3) && cell && !cell.ownedRecord && cell.mutable &&
          !cell.exported && validOwnedGeneratorPlan(op[2],ownedGeneratorDirect), 'Invalid owned generator declaration')
        cell.ownedRecord = 'owned-generator'
        continue
      }
      if(asyncIterator&&op?.[0]==='owned-async-iterator-def'||resumableIterator&&op?.[0]==='owned-iterator-def'){
        const cell=local.get(op[1])?.cell
        check(cell&&!cell.mutable&&!cell.exported&&!cell.ownedRecord,'Invalid bounded resumable owned iterator declaration')
        cell.ownedRecord='owned-iterable'
        continue
      }
      if (op?.[0] === 'owned-iterator-def') {
        const cell = local.get(op[1])?.cell
        check(ownedCustomIterator && tuple(op, 3) && cell && !cell.ownedRecord && !cell.mutable &&
          !cell.exported && validOwnedIterator(op[2]), 'Invalid owned IteratorRecord declaration')
        cell.ownedRecord = 'owned-iterable'
        continue
      }
      if (op?.[0] === 'owned-array-bind') {
        check(ownedBinding && tuple(op, 3) && validOwnedArrayPattern(op[2], name =>
          local.get(name)?.own && !local.get(name).cell.mutable && !local.get(name).cell.ownedRecord), 'Invalid owned array binding declaration')
        for (const [kind, name] of op[2]) if (kind === 'rest') local.get(name).cell.ownedRecord = 'array'
        continue
      }
      if (op?.[0] === 'owned-array-def') {
        const cell = local.get(op[1])?.cell
        check(ownedArrays && tuple(op, 3) && cell && !cell.mutable && !cell.ownedRecord &&
          validOwnedArrayElements(op[2], ref => ownedSpread && ownedRecordName(ref)), 'Invalid owned array declaration')
        cell.ownedRecord = 'array'
        continue
      }
      if (op?.[0] === 'owned-symbol-def' || op?.[0] === 'owned-symbol-alias') {
        const cell = local.get(op[1])?.cell, mutable = op[0] === 'owned-symbol-alias'
        check(ownedKeys && tuple(op, 3) && cell && !cell.ownedRecord && !cell.exported && cell.mutable === mutable,
          'Invalid owned symbol declaration')
        cell.ownedRecord = mutable ? 'symbol-alias' : 'symbol'
        continue
      }
      if (['owned-class-def', 'owned-class-construct', 'owned-derived-class-def', 'owned-private-class-def', 'owned-derived-private-class-def'].includes(op?.[0])) {
        const cell = local.get(op[1])?.cell, kind = op[0] === 'owned-class-construct' ? 'instance' : 'class'
        check(ownedClasses && (op[0] === 'owned-derived-private-class-def' ? ownedDerivedPrivate && tuple(op, 6) : op[0] === 'owned-derived-class-def' ? ownedDerived && tuple(op, 5) :
          op[0] === 'owned-private-class-def' ? ownedPrivate && tuple(op, 5) : tuple(op, 4)) && cell && !cell.ownedRecord && cell.mutable === (kind === 'class'),
          'Invalid scoped owned class declaration or instance')
        cell.ownedRecord = kind
        continue
      }
      if (op?.[0] === 'owned-record-prototype') {
        const cell = local.get(op[1])?.cell
        check(ownedPrototypes && tuple(op, 3) && cell && !cell.mutable && !cell.ownedRecord,
          'Invalid owned prototype record declaration')
        cell.ownedRecord = 'prototype'
        continue
      }
      if (op?.[0] === 'owned-record-alias' || ownedMethods && op?.[0] === 'owned-method-extract') {
        const cell = local.get(op[1])?.cell
        check(ownedAliases && tuple(op, op[0] === 'owned-method-extract' ? 4 : 3) && cell && !cell.mutable && !cell.exported && !cell.ownedRecord, 'Invalid private owned record alias')
        cell.ownedRecord = 'alias'
        continue
      }
      if (op?.[0] !== 'owned-record-def') continue
      const cell = local.get(op[1])?.cell
      check(cell && !cell.ownedRecord && (tuple(op, 3) && (['empty', 'var'].includes(op[2]) || !ownedOrdinary && ownedCallables && op[2] === 'callable') ||
          ownedOrdinary && tuple(op, 4) && op[2] === 'ordinary' && validOwnedOrdinary(op[3], ownedMethods, null, null, ownedDefaults)) &&
        cell.mutable === (op[2] !== 'empty'), 'Invalid owned record declaration')
      cell.ownedRecord = op[2]
      cell.ownedCallable = ['callable', 'ordinary'].includes(op[2])
      if (ownedDefaults && hasOwnedArrayDefaults(op[3])) cell.ownedDefaults = true
      cell.ownedArity = op[2] === 'ordinary' ? ownedArity(op[3]) : cell.ownedCallable ? 1 : null
    }
    if (isDefaultCallableFormat(plan.format)) for (const step of m.steps) {
      if (step?.[0] !== 'hoist-default-callable' && step?.[0] !== 'eval-default-callable') continue
      const target = callableBinding(step), def = local.get(target)?.cell
      const named = step[0] === 'hoist-default-callable' && tuple(step, 3) && name(step[2])
      const capture = namespaceGraph && step[0] === 'eval-default-callable' && tuple(step[1], 2) && step[1][0] === 'capture' && name(step[1][1])
      const factory = namespaceGraph && step[0] === 'eval-default-callable' && tuple(step, 3) && name(target) &&
        ((tuple(step[1], 2) || (tuple(step[1], 3) && number(step[1][2]) || tuple(step[1], 4) && !['pause', 'eval', 'arguments'].includes(step[1][1]) &&
          [0, 1].includes(step[1][3]) && isClosureDelta(step[1][2]) && step[1][2]?.[1] !== step[1][1] && step[1][2]?.[2] !== step[1][1] && (!['nested-reply-call', 'retained-reply-call', 'iteration-retained-call', 'iteration-pair-call', 'iteration-batch-call', 'iteration-shared-call'].includes(step[1][2]?.[0]) || step[1][3] === 1 && !step[1][2].slice(1).includes(step[1][1])) && (!['local-program', 'suspended-local-program', 'staged-local-program', 'branch-local-program', 'join-branch-local-program', 'loop-local-program', 'loop-finally-program', 'cleanup-local-program', 'return-cleanup-program', 'catch-return-program', 'catch-finally-program', 'nested-handler-program', 'nested-finally-program'].includes(step[1][2]?.[0]) || step[1][2][3] !== step[1][1]) && (step[1][2]?.[0] !== 'staged-local-program' ||
          step[1][3] === 1 && closureStageBindings(step[1][2]).every(([binding]) => binding !== step[1][1])) &&
          (!['branch-local-program', 'join-branch-local-program'].includes(step[1][2]?.[0]) || step[1][3] === 1 &&
          step[1][2][6][2] !== step[1][1] && step[1][2]?.[7] !== step[1][1]) &&
          (!['loop-local-program', 'loop-finally-program'].includes(step[1][2]?.[0]) ||
          step[1][3] === 1 && step[1][2][6][2] !== step[1][1] && step[1][2][6][4] !== step[1][1]) &&
          (!['cleanup-local-program', 'return-cleanup-program'].includes(step[1][2]?.[0]) || step[1][3] === 1 && step[1][2][6][1] !== step[1][1]) && (!['catch-return-program', 'catch-finally-program', 'nested-handler-program', 'nested-finally-program'].includes(step[1][2]?.[0]) ||
          step[1][3] === 1 && step[1][2][6][1] !== step[1][1] && (step[1][2][0] === 'nested-finally-program' || step[1][2][6][2] !== step[1][1]) && step[1][2]?.[7]?.[1] !== step[1][1]))) && step[1][0] === 'factory-create' && name(step[1][1]) ||
         tuple(step[1], 3) && step[1][0] === 'factory-call' && name(step[1][1]) && number(step[1][2]) ||
         step[0] === 'eval-default-callable' && (isBoundedRecursiveBody(step[1]) || isBoundedOrdinaryLeaf(step[1]) || (isBoundedOrdinaryCaller(step[1]) || isBoundedOrdinaryPair(step[1]) || isBoundedOrdinaryChoice(step[1]) || isBoundedExpressionBody(step[1])) && ordinaryCallees(step[1]).every(name)) || tuple(step[1], 5) && step[1][0] === 'closure-choice' && name(step[1][1]) && number(step[1][2]) && step[1].slice(3).every(name))
      check((factory || (named || tuple(step, 2)) && (number(step[1]) || capture)) && def && !def.callable &&
        (factory ? !def.mutable && (step[1][0] !== 'factory-create' && !boundedNumericCallable(step[1][0]) || !def.exported) : named ? !def.exported && bounded(m.exports) && m.exports.some((item) =>
          tuple(item, 3) && item[0] === 'local' && item[1] === 'default' && item[2] === target) : def.exported && !def.mutable),
        'Invalid defining callable declaration')
      def.callable = step[0]
      def.ordinaryArity = ordinaryArity(step[1])
      def.ordinaryRest = ordinaryRest(step[1])
      def.ordinaryStrictTuple = ordinaryStrictTuple(step[1])
      def.ordinaryDefault = ordinaryHasDefault(step[1])
      def.ordinaryFirstDefault = ordinaryHasFirstDefault(step[1])
      def.ordinaryNullable = ordinaryNullable(step[1])
      def.ordinaryResult = ordinaryResultType(step[1])
      def.factory = factory ? step[1][0] === 'closure-choice' ? 'factory-call' : step[1][0] : null
      const asyncFactory = factory && step[1][0] === 'factory-call' && m.steps.find(([tag, descriptor, name]) =>
        tag === 'eval-default-callable' && name === step[1][1] && descriptor?.[0] === 'factory-create' && descriptor.length === 4)
      def.asyncClosure = Boolean(asyncFactory)
      def.parameterizedClosure = Boolean(asyncFactory && Array.isArray(asyncFactory[1][2]))
    }
  }
  check(graph.has(plan.entry), 'Missing entry')
  let jsonHost
  if (Object.hasOwn(plan, 'host')) {
    check(namespaceGraph, 'Wrong source-text JSON host profile')
    jsonHost = prepareNamespaceJsonHost(plan.host, graph)
  }
  // First enumerate every local declaration and dependency. Resolve names in
  // the complete graph before evaluating any module body.
  let pauses = 0
  for (const { m, local, aliases, explicit, stars, nsSources } of graph.values()) {
    const deps = new Set()
    for (const i of m.imports) {
      check(tuple(i, 3) && path(i[0]) && graph.has(i[0]) && isExport(i[1]) && bindingName(i[2]) &&
        !reserved(i[2]) && !local.has(i[2]) && !aliases.has(i[2]), 'Invalid or duplicate import')
      aliases.set(i[2], [i[0], i[1]])
      deps.add(i[0])
    }
    if (namespaces) {
      check(bounded(m.namespaceImports), 'Missing namespace table')
      for (const i of m.namespaceImports) {
        check(tuple(i, 2) && path(i[0]) && graph.has(i[0]) && name(i[1]) && !reserved(i[1]) &&
          !local.has(i[1]) && !aliases.has(i[1]) && !nsSources.has(i[1]), 'Invalid namespace import')
        nsSources.set(i[1], i[0])
        deps.add(i[0])
      }
    } else check(!Object.hasOwn(m, 'namespaceImports'), 'Wrong namespace profile')
    for (const [n, , exported] of m.bindings) {
      if (exported) explicit.set(n, ['local', n])
    }
    if (sourceRequests) {
      check(bounded(m.effectImports), 'Missing effect imports')
      for (const url of m.effectImports) {
        check(path(url) && graph.has(url), 'Missing effect module')
        deps.add(url)
      }
    } else check(!Object.hasOwn(m, 'effectImports'), 'Wrong explicit source request profile')
    if (reexports) {
      check(bounded(m.exports) && bounded(m.requests), 'Missing re-export tables')
      for (const e of m.exports) {
        check(Array.isArray(e), 'Invalid export')
        const [kind, n, from, target] = e
        if (kind === 'star') {
          check(tuple(e, 2) && path(n) && graph.has(n), 'Invalid star export')
          stars.push(n)
          deps.add(n)
          continue
        }
        check(isExport(n) && !explicit.has(n), 'Duplicate explicit export')
        if (kind === 'local') {
          check(tuple(e, 3) && bindingName(from) && (local.has(from) || aliases.has(from) || (namespaceExports && nsSources.has(from))), 'Missing local export')
          explicit.set(n, ['local', from])
        } else if (namespaceExports && kind === 'namespace') {
          check(tuple(e, 3) && path(from) && graph.has(from), 'Invalid namespace export')
          explicit.set(n, ['namespace', from])
          deps.add(from)
        } else {
          check(kind === 'indirect' && tuple(e, 4) && path(from) && graph.has(from) && isExport(target), 'Invalid indirect export')
          explicit.set(n, ['indirect', from, target])
          deps.add(from)
        }
      }
      check(m.requests.length === deps.size && m.requests.every((url) => deps.delete(url)), 'Invalid request list')
    } else {
      check(!Object.hasOwn(m, 'exports') && !Object.hasOwn(m, 'requests'), 'Wrong re-export profile')
    }
  }

  const ambiguous = Symbol('ambiguous')
  const namespaceRef = (url) => {
    if (!namespaceRefs.has(url)) namespaceRefs.set(url, { namespace: url })
    return namespaceRefs.get(url)
  }
  function resolveExport(url, name, visited = new Set(), depth = 0) {
    check(depth <= 128, 'Export resolution exceeds bounded depth')
    const marker = key(url, name)
    if (visited.has(marker)) return null
    visited.add(marker)
    const { local, aliases, explicit, stars, nsSources } = graph.get(url)
    const e = explicit.get(name)
    if (e?.[0] === 'namespace') return namespaceRef(e[1])
    if (e?.[0] === 'indirect') return resolveExport(e[1], e[2], visited, depth + 1)
    if (e?.[0] === 'local') {
      if (namespaceExports && nsSources.has(e[1])) return namespaceRef(nsSources.get(e[1]))
      const alias = aliases.get(e[1])
      return alias ? resolveExport(alias[0], alias[1], visited, depth + 1) : local.get(e[1]).cell
    }
    if (name === 'default') return null
    let result = null
    for (const dep of stars) {
      const next = resolveExport(dep, name, visited, depth + 1)
      if (next === ambiguous || (next && result && next !== result)) return ambiguous
      if (next) result = next
    }
    return result
  }
  const resolveRequired = (url, name) => {
    const cell = resolveExport(url, name)
    check(cell !== ambiguous, 'Ambiguous named export')
    check(cell, 'Missing named export')
    return cell
  }
  function namespaceBindings(url) {
    const names = new Set(), visited = new Set()
    function collect(module, throughStar) {
      if (visited.has(module)) return
      visited.add(module)
      const { explicit, stars } = graph.get(module)
      for (const n of explicit.keys()) if (!throughStar || n !== 'default') names.add(n)
      for (const dep of stars) collect(dep, true)
    }
    collect(url, false)
    const members = new Map()
    for (const n of names) {
      const cell = resolveExport(url, n)
      if (cell && cell !== ambiguous) members.set(n, cell)
    }
    return members
  }

  let dynamicCount = 0
  const intrinsicRequests=new Map(), intrinsicTargets=new Set(), intrinsicOwners=new Set(), intrinsicAwaitOwners=new Set(), intrinsicErrorOwners=new Set()
  function resolvePath(parts, owner) {
    check(Array.isArray(parts) && parts.length >= 1 && parts.length <= 5 && name(parts[0]) &&
      parts.slice(1).every(isExport), 'Invalid namespace path')
    const [root, ...members] = parts
    let found = owner.nsSources.has(root)
      ? namespaceRef(owner.nsSources.get(root)) : owner.local.get(root)?.cell
    for (const member of members) {
      check(found?.namespace, 'Expected namespace in path')
      found = namespaceBindings(found.namespace).get(member)
    }
    check(found, 'Absent namespace member read unsupported')
    return found
  }
  for (const owner of graph.values()) {
    const { m, local, aliases, explicit, ns, nsSources, dynamicAliases } = owner
    for (const [n, e] of explicit) {
      if (e[0] === 'indirect') resolveRequired(m.url, n)
    }
    for (const [n, [dep, from]] of aliases) local.set(n, { cell: resolveRequired(dep, from), own: false })
    for (const [alias, url] of nsSources) ns.set(alias, namespaceBindings(url))
    for (const op of m.steps) {
      if(op?.[0]==='dynamic-import-catch-bound'){
        check(intrinsicDynamic&&tuple(op,3)&&local.get(op[1])?.cell.importIdentity&&!intrinsicOwners.has(m.url)&&
          path(op[2])&&op[2]!==m.url&&graph.has(op[2])&&(intrinsicDynamicDag||dependencies(graph.get(op[2]).m).length===0),
          'Invalid bound intrinsic module import')
        intrinsicRequests.set(m.url,op[2]);intrinsicTargets.add(op[2]);intrinsicOwners.add(m.url)
        continue
      }
      if (op?.[0] === 'dynamic-import-join') {
        check(plan.format === dynamicJoinGraphFormat && m.url === plan.entry && tuple(op, 3) &&
          tuple(op[1], 2) && new Set(op[1]).size === 2 && op[1].every((n) => name(n) && !reserved(n) &&
            !local.has(n) && !ns.has(n) && !dynamicAliases.has(n)) &&
          path(op[2]) && op[2] !== plan.entry && graph.has(op[2]) && dependencies(graph.get(op[2]).m).length === 0 &&
          ++dynamicCount === 1, 'Invalid joined bundle import')
        for (const alias of op[1]) dynamicAliases.set(alias, undefined)
        continue
      }
      if (op?.[0] !== 'dynamic-import' && op?.[0] !== 'dynamic-import-catch') continue
      check(dynamic && (op[0] === 'dynamic-import-catch') === [dynamicCatchGraphFormat, dynamicBranchGraphFormat].includes(plan.format) && (plan.format === dynamicBranchGraphFormat ? m.url !== plan.entry : m.url === plan.entry) && tuple(op, 3) && name(op[1]) && !reserved(op[1]) && path(op[2]) &&
        op[2] !== plan.entry && (op[0] !== 'dynamic-import-catch' || graph.has(op[2]) && dependencies(graph.get(op[2]).m).length === 0) && ++dynamicCount <= 8 && !local.has(op[1]) && !ns.has(op[1]) && !dynamicAliases.has(op[1]),
        'Invalid dynamic import instruction')
      dynamicAliases.set(op[1], undefined)
    }
    const scopedJson = jsonHost?.aliases(m.url) ?? []
    check(scopedJson.every((alias) => !local.has(alias) && !nsSources.has(alias)), 'JSON binding collides with source text')
    const symbols = new Map()
    const symbolKey = key => ownedKeys && symbols.has(ownedSymbolBinding(key))
    const admittedKey = key => ownedRecordKey(key) || symbolKey(key)
    const slotArity = (owner, key) => {
      const binding = ownedSymbolBinding(key)
      if (!binding || symbols.get(binding) === 'symbol') return methodSlots.arity(owner, key)
      const sizes = [...symbols].filter(([, role]) => role === 'symbol').map(([id]) =>
        methodSlots.arity(owner, ['owned-symbol-key', id]))
      return sizes.length && sizes[0] && sizes.every(size => size === sizes[0]) ? sizes[0] : null
    }
    const checkValue = (v) => {
      if (ownedArrays && v?.[0] === 'owned-reflect-define-data') {
        check(tuple(v, 4) && readyOwned.has(v[1]) && admittedKey(v[2]) && validOwnedDescriptor(v[3]),
          'Invalid owned Reflect data descriptor definition')
        return
      }
      if (ownedIntegrity && v?.[0] === 'owned-is-extensible') {
        check(tuple(v, 2) && readyOwned.has(v[1]), 'Invalid owned extensibility query')
        return
      }
      if (ownedDescriptors && v?.[0] === 'owned-descriptor-flag') {
        check(tuple(v, 4) && readyOwned.has(v[1]) && admittedKey(v[2]) && ownedDataFlags.includes(v[3]),
          'Invalid owned data descriptor flag query')
        return
      }
      if (ownedOwnKeys && v?.[0] === 'owned-key-at-is') {
        check(tuple(v, 4) && readyOwned.has(v[1]) && Number.isSafeInteger(v[2]) && v[2] >= 0 && v[2] < 24 &&
          (symbolKey(v[3]) || validOwnedScalarLiteral(['owned-string', v[3]])), 'Invalid owned scalar key query')
        return
      }
      if (ownedSetters && v?.[0] === 'owned-set' || ownedUpdates && v?.[0] === 'owned-update-add') {
        check(tuple(v, 4) && readyOwned.has(v[1]) && admittedKey(v[2]) && !['owned-set', 'owned-update-add'].includes(v[3]?.[0]),
          'Invalid owned Set operand')
        checkValue(v[3])
        return
      }
      if (ownedMethods && v?.[0] === 'owned-member-call') {
        const arity = slotArity(v[1], v[2])
        const args = v[3]
        const inScope = ref => readyOwned.has(ref) && local.get(ref)?.own
        check(tuple(v, 4) && local.get(v[1])?.own && admittedKey(v[2]) && Array.isArray(args) &&
          arity === args.length && (ownedArguments ? Array.from(args).every(tree =>
            validOwnedArgumentTree(tree, { read: inScope, symbol: symbolKey, assignSymbol: (a, b) => symbols.get(a) === 'mutable' && symbols.get(b) === 'symbol', assign: (owner, key, target) => {
              const cell = inScope(target) && local.get(target).cell
              return inScope(owner) && cell?.ownedCallable && slotArity(owner, key) === cell.ownedArity
            } })) : validOwnedActuals(args)), 'Invalid owned member call operand')
        return
      }
      if (ownedSpread && v?.[0] === 'owned-spread-call') {
        const target = local.get(v[1])?.cell, args = v[2]
        check(tuple(v, 3) && target?.ownedCallable && Array.isArray(args) && args.length >= 1 && args.length <= 2 &&
          args.some(a => a?.[0] === 'owned-array-spread') && Array.from(args).every(a =>
            tuple(a, 2) && (a[0] === 'owned-array-spread' ? readyArrays.has(a[1]) : a[0] === 'number' && validOwnedScalarLiteral(a)) ||
            tuple(a, 3) && a[0] === 'owned-property' && local.get(a[1])?.own && readyOwned.has(a[1]) && admittedKey(a[2])),
          'Invalid owned spread call operand')
        return
      }
      if (ownedCallables && v?.[0] === 'owned-call') {
        const target = local.get(v[1])?.cell
        check(tuple(v, 3) && target?.ownedCallable && (ownedOrdinary ? validOwnedActuals(v[2]) && target.ownedArity === v[2].length
          : validOwnedScalarLiteral(['number', v[2]])), 'Invalid owned call operand')
        return
      }
      if (ownedNested && v?.[0] === 'owned-path') {
        check(tuple(v, 3) && local.get(v[1])?.cell.ownedRecord && !['class', 'symbol', 'symbol-alias', 'owned-iterable', 'owned-generator', 'owned-generator-instance', 'owned-generator-result', 'owned-async-generator', 'owned-async-instance', 'owned-async-ticket'].includes(local.get(v[1]).cell.ownedRecord) && ownedRecordPath(v[2]), 'Invalid owned nested scalar projection')
        return
      }
      if (v?.[0] === 'owned-generator-result-get') {
        check(ownedGeneratorDirect && tuple(v,3) && readyGeneratorResults.has(v[1]) && ['value','done'].includes(v[2]),
          'Invalid generator result projection')
        return
      }
      if (ownedRecords && v?.[0] === 'owned-property') {
        check(tuple(v, 3) && local.get(v[1])?.cell.ownedRecord && !['class', 'symbol', 'symbol-alias', 'owned-iterable', 'owned-generator', 'owned-generator-instance', 'owned-generator-result', 'owned-async-generator', 'owned-async-instance', 'owned-async-ticket'].includes(local.get(v[1]).cell.ownedRecord) && admittedKey(v[2]), 'Invalid owned scalar projection')
        return
      }
      if (ownedRecords && validOwnedScalarLiteral(v)) return
      if (namespaceGraph && v?.[0] === 'closure-identical') {
        check(tuple(v, 3) && (v.slice(1).every((key) => local.get(key)?.cell.factory === 'factory-call') ||
          v.slice(1).every((key) => nsSources.has(key))),
          'Expected two linked closures for identity comparison')
        return
      }
      if (namespaceGraph && v?.[0] === 'call-recursive') {
        check(tuple(v, 3) && local.get(v[1])?.own && boundedNumericCallable(local.get(v[1]).cell.factory) && local.get(v[1]).cell.ordinaryArity === 1 && !local.get(v[1]).cell.ordinaryRest &&
          boundedRecursiveArgument(v[2]), 'Expected bounded named recursive call')
        return
      }
      if (namespaceGraph && ['call-default', 'call-namespace-default'].includes(v?.[0])) {
        check(tuple(v, 2), 'Invalid bounded callable operation')
        if (v[0] === 'call-namespace-default') {
          check(Array.isArray(v[1]) && v[1].length >= 2 && resolvePath(v[1], owner).callable && resolvePath(v[1], owner).factory !== 'factory-create' && !boundedNumericCallable(resolvePath(v[1], owner).factory) && !resolvePath(v[1], owner).asyncClosure, 'Expected bounded callable through namespace')
        } else {
          const binding = local.get(v[1])
          check(name(v[1]) && binding?.cell.callable && (!binding.own || binding.cell.callable === 'hoist-default-callable' || binding.cell.factory === 'factory-call') && binding.cell.factory !== 'factory-create' && !boundedNumericCallable(binding.cell.factory) && !binding.cell.asyncClosure,
            'Expected a local declaration or imported default callable')
        }
        return
      }
      if (v?.[0] === 'json-count') {
        check(tuple(v, 2) && jsonHost?.has(m.url, v[1]), 'Unbound scoped JSON alias')
        return
      }
      if (tuple(v, 2) && v[0] === 'namespace-keys') {
        check((plan.format === namespaceReflectionGraphFormat || unicode) && ns.has(v[1]), 'Invalid namespace keys operand')
        return
      }
      if (namespaceExports && tuple(v, 2) && v[0] === 'namespace-path') {
        const target = resolvePath(v[1], owner)
        check(!target.namespace && !target.callable, 'Namespace object or callable is not a portable value')
        return
      }
      if (namespaceExports && tuple(v, 3) && v[0] === 'namespace-identical') {
        check(resolvePath(v[1], owner).namespace && resolvePath(v[2], owner).namespace,
          'Namespace comparison requires namespaces')
        return
      }
      if (namespaces && tuple(v, 3) && (v[0] === 'namespace-get' || v[0] === 'namespace-has')) {
        check(name(v[1]) && exportedName(v[2]) && (ns.has(v[1]) || dynamicAliases.has(v[1])), 'Invalid namespace operand')
        if (dynamicAliases.has(v[1])) {
          check(plan.format !== dynamicCatchGraphFormat && plan.format !== dynamicJoinGraphFormat && plan.format !== dynamicBranchGraphFormat, 'Caught imports only support identity observation')
          return
        }
        check(v[0] !== 'namespace-get' || (ns.get(v[1]).has(v[2]) && !ns.get(v[1]).get(v[2]).namespace &&
          !ns.get(v[1]).get(v[2]).callable), 'Absent namespace member or nonportable object')
        return
      }
      if(v?.[0]==='import-cell-identical'){
        check(intrinsicDynamic&&tuple(v,3)&&v.slice(1).every(alias=>local.get(alias)?.cell.importIdentity), 'Expected opaque import-result operands')
        return
      }
      if (dynamic && tuple(v, 3) && v[0] === 'namespace-same') {
        check(dynamicAliases.has(v[1]) && dynamicAliases.has(v[2]), 'Expected dynamic namespaces')
        return
      }
      check(tuple(v, 2) && ((v[0] === 'number' && number(v[1])) ||
        (v[0] === 'binding' && bindingName(v[1]) && local.has(v[1]) && !local.get(v[1]).cell.importIdentity && !local.get(v[1]).cell.ownedRecord && !local.get(v[1]).cell.namespace && !local.get(v[1]).cell.callable)), 'Invalid module operand')
    }
    const methodSlots = createOwnedMethodBindings(), accessorSlots = new Set(), classPlans = new Map(), derivedPlans = new Set()
    const readyArrays = new Set(), readyIterators = new Set(), generatorRequests = new Map(), readyGeneratorResults = new Set()
    const asyncDirect=ownedQueuedAsync&&checkOwnedAsyncDirect(ownedQueuedAsyncTapes)
    const init = new Set(), readyOwned = new Set([...local].filter(([, ref]) => ref.own && ['callable', 'ordinary'].includes(ref.cell.ownedRecord)).map(([key]) => key))
    const groups = pendingGroupSites(m.steps)
    check(!groups.length || (plan.format === pendingGroupsGraphFormat || plan.format === pendingOverlapRejectionGraphFormat) && groups.every(({ label }) => !local.has(label) &&
      !graph.get(m.url).ns.has(label) && !reserved(label)), 'Pending group label conflicts with a module binding')
    for (const [instruction, op] of m.steps.entries()) {
      check(Array.isArray(op) && op.length > 0, 'Invalid instruction')
      if (ownedRecords && op[0] === 'owned-record-def') {
        check(!init.has(op[1]), 'Duplicate owned record declaration')
        init.add(op[1])
        if (op[2] === 'empty') readyOwned.add(op[1])
        continue
      }
      if (op[0] === 'owned-generator-instance') {
        check(ownedGeneratorDirect && tuple(op,4) && !init.has(op[1]) && local.get(op[2])?.own &&
          local.get(op[2]).cell.ownedRecord==='owned-generator' && ownedGeneratorInput(op[3]), 'Invalid owned generator instance')
        init.add(op[1])
        generatorRequests.set(op[1],0)
        continue
      }
      if (op[0] === 'owned-generator-request') {
        const issued = generatorRequests.get(op[2])
        check(ownedGeneratorDirect && tuple(op,5) && !init.has(op[1]) && issued < ownedGeneratorRequestLimit &&
          ['next','return'].includes(op[3]) && ownedGeneratorValue(op[4]), 'Invalid owned generator request')
        init.add(op[1])
        generatorRequests.set(op[2],issued+1)
        readyGeneratorResults.add(op[1])
        continue
      }
      if (op[0] === 'owned-generator-def') {
        check(ownedGenerator && !init.has(op[1]), 'Duplicate generator declaration')
        init.add(op[1])
        continue
      }
      if (op[0] === 'owned-iterator-def') {
        check((ownedCustomIterator||resumableIterator) && !init.has(op[1]), 'Duplicate iterator declaration')
        init.add(op[1])
        readyIterators.add(op[1])
        continue
      }
      if(['owned-async-instance','owned-async-request','owned-async-await'].includes(op[0])){
        const [tag,dest,src,kind,value]=op
        check(ownedQueuedAsync && !init.has(dest) &&
          (tag==='owned-async-instance' ? tuple(op,4)&&local.get(src)?.own&&local.get(src).cell.ownedRecord==='owned-async-generator'&&asyncDirect.instance(dest,kind) :
           tag==='owned-async-request' ? tuple(op,5)&&asyncDirect.request(dest,src,kind,value) : tuple(op,3)&&asyncDirect.await(src)),
          'Invalid queued async generator operation')
        init.add(dest)
        if(tag==='owned-async-await')readyGeneratorResults.add(dest)
        continue
      }
      if(asyncIterator&&op[0]==='owned-async-pulse')continue
      if (op[0] === 'owned-async-generator-def' || op[0] === 'owned-for-await' || op[0] === 'owned-async-pulse') {
        check(ownedAsyncGenerator && (op[0]==='owned-async-generator-def' ? !init.has(op[1]) :
          op[0]==='owned-async-pulse' ? tuple(op,2)&&asyncPulseValues(op[1]) : !ownedQueuedAsync&&tuple(op,3)&&
          validOwnedAsyncHead(op[1],name=>local.get(name)?.own&&local.get(name).cell.ownedRecord==='owned-async-generator') &&
          validOwnedEarlyAsyncBody(op[2],body=>validOwnedForOfBody(body,name=>readyArrays.has(name),true),ownedAsyncCompletion)),
          'Invalid owned intrinsic async operation')
        if(op[0]==='owned-async-generator-def')init.add(op[1])
        continue
      }
      if (op[0] === 'owned-for-of') {
        check(ownedIteration && tuple(op, 3) && (readyArrays.has(op[1]) || ownedCustomIterator && readyIterators.has(op[1]) ||
          ownedGenerator && tuple(op[1],3) && op[1][0]==='generator-call' && local.get(op[1][1])?.own &&
          local.get(op[1][1]).cell.ownedRecord==='owned-generator' && ownedGeneratorInput(op[1][2])) &&
          validOwnedForOfBody(op[2], name => readyArrays.has(name), ownedCustomIterator),
          'Invalid owned for-of operands')
        continue
      }
      if (ownedBinding && op[0] === 'owned-array-bind') {
        check(readyArrays.has(op[1]) && validOwnedArrayPattern(op[2], (name, kind) => {
          const ref = local.get(name)
          return ref?.own && !init.has(name) && (kind === 'rest' ?
            ref.cell.ownedRecord === 'array' && !ref.cell.exported : !ref.cell.ownedRecord)
        }), 'Invalid owned array binding operands')
        for (const [kind, name] of op[2]) if (kind !== 'elision') {
          init.add(name)
          if (kind === 'rest') { readyArrays.add(name); readyOwned.add(name) }
        }
        continue
      }
      if(asyncIterator&&asyncIteratorOps.includes(op[0])){
        if(op[0]==='owned-async-iterator-def')init.add(op[1])
        continue
      }
      if(resumableIterator&&resumableIteratorOps.includes(op[0])){
        continue
      }
      if(loopResume&&loopOps.includes(op[0])){
        if(['owned-loop-symbol-def','owned-loop-symbol-table','owned-loop-record-def'].includes(op[0])||op[0]==='owned-loop-error-def'||op[0]==='owned-loop-array-read'){
          const ref=local.get(op[1])
          check(ref?.own&&!ref.cell.mutable&&!init.has(op[1]),'Invalid owned async for-of result binding')
          init.add(op[1])
        }
        continue
      }
      if(cursorResume&&cursorOps.includes(op[0])){
        const [tag,cell,src]=op
        if(tag!=='owned-cursor-set'){
          const ref=local.get(cell)
          check(ref?.own&&!ref.cell.mutable&&!init.has(cell),'Invalid owned cursor/result binding')
          init.add(cell)
        }
        continue
      }
      if (ownedArrays && op[0] === 'owned-array-def') {
        check(!init.has(op[1]) && validOwnedArrayElements(op[2], ref => ownedSpread && readyArrays.has(ref)),
          'Invalid ready owned array operand')
        readyArrays.add(op[1])
        init.add(op[1])
        readyOwned.add(op[1])
        continue
      }
      if (ownedKeys && ['owned-symbol-def', 'owned-symbol-alias'].includes(op[0])) {
        const [tag, cell, src] = op, alias = tag === 'owned-symbol-alias'
        check(!init.has(cell) && (alias ? symbols.get(src) === 'symbol' : validOwnedScalarLiteral(['owned-string', src])) &&
          (alias || [...symbols.values()].filter(role => role === 'symbol').length < 4), 'Invalid owned Symbol definition')
        init.add(cell)
        symbols.set(cell, alias ? 'mutable' : 'symbol')
        continue
      }
      if (ownedClasses && (op[0] === 'owned-class-def' || ownedPrivate && op[0] === 'owned-private-class-def')) {
        const [_, cell, constructor, methods] = op, proto = ownedClassPrototypeKey(cell)
        check(!init.has(cell) && (op[0] === 'owned-private-class-def' ? validOwnedPrivateClass(constructor, methods, op[4]) :
          validOwnedClass(constructor, methods)), 'Invalid owned class descriptor')
        init.add(cell)
        classPlans.set(cell, proto)
        for (const [key, body] of methods) methodSlots.install(proto, key, ownedArity(body))
        continue
      }
      if (ownedDerived && (op[0] === 'owned-derived-class-def' || ownedDerivedPrivate && op[0] === 'owned-derived-private-class-def')) {
        const [_, cell, parent, constructor, methods, field] = op, proto = ownedClassPrototypeKey(cell)
        check(!init.has(cell) && classPlans.has(parent) && !derivedPlans.has(parent) &&
          (op[0] !== 'owned-derived-private-class-def' || ownedPrivateName(field)) &&
          validOwnedDerived(constructor, methods, ownedSuperMethods ? (key, arity) =>
            methodSlots.arity(classPlans.get(parent), key) === arity : null, field ?? null) && methodSlots.prototype(proto, classPlans.get(parent)), 'Invalid owned derived class descriptor')
        init.add(cell)
        classPlans.set(cell, proto)
        derivedPlans.add(cell)
        for (const [key, body] of methods) methodSlots.install(proto, key, ownedArity(body))
        continue
      }
      if (ownedClasses && op[0] === 'owned-class-construct') {
        const [_, instance, constructor, arg] = op, proto = classPlans.get(constructor)
        check(!init.has(instance) && proto && (validOwnedScalarLiteral(['number',arg])||importedConstructor&&arg?.[0]==='binding'&&local.get(arg[1])?.own===false) &&
          methodSlots.prototype(instance, proto), 'Invalid owned Construct operand')
        init.add(instance)
        readyOwned.add(instance)
        continue
      }
      if (ownedPrototypes && op[0] === 'owned-record-prototype') {
        const [_, child, parent] = op, ref = local.get(parent)
        check(!init.has(child) && readyOwned.has(parent) && ref?.own && !ref.cell.ownedCallable &&
          methodSlots.prototype(child, parent), 'Invalid owned prototype chain')
        init.add(child)
        readyOwned.add(child)
        continue
      }
      if (ownedIntegrity && op[0] === 'owned-integrity') {
        check(tuple(op, 3) && readyOwned.has(op[1]) && ['preventExtensions', 'seal', 'freeze'].includes(op[2]),
          'Invalid owned integrity operation')
        continue
      }
      if (ownedDescriptors && op[0] === 'owned-define-data') {
        check(tuple(op, 4) && readyOwned.has(op[1]) && admittedKey(op[2]) && validOwnedDescriptor(op[3]),
          'Invalid owned data descriptor definition')
        continue
      }
      if (ownedOwnKeys && op[0] === 'owned-delete-data') {
        check(tuple(op, 3) && readyOwned.has(op[1]) && admittedKey(op[2]), 'Invalid owned data deletion')
        continue
      }
      if (ownedSetters && op[0] === 'owned-set-effect') {
        check(tuple(op, 2) && (op[1]?.[0] === 'owned-set' || ownedUpdates && op[1]?.[0] === 'owned-update-add'), 'Invalid owned Set effect')
        checkValue(op[1])
        continue
      }
      if (ownedAccessors && (op[0] === 'owned-accessor-install' || ownedSetters && op[0] === 'owned-setter-install')) {
        const [_, owner, key, body] = op, prior = m.steps[instruction - 1], slot = JSON.stringify([owner, key, op[0]])
        check(tuple(op, 4) && readyOwned.has(owner) && prior?.[1] === owner &&
          (prior[0] === 'owned-record-prototype' || prior[0] === 'owned-record-def' && prior[2] === 'empty' ||
            prior[0] === 'owned-accessor-install' || ownedSetters && prior[0] === 'owned-setter-install') && ownedRecordKey(key) && !accessorSlots.has(slot) &&
          (op[0] === 'owned-accessor-install' ? validOwnedGetter(body) : validOwnedSetter(body)), 'Invalid owned accessor installation')
        accessorSlots.add(slot)
        continue
      }
      if (ownedMethods && op[0] === 'owned-method-install') {
        const [_, owner, key, target] = op, binding = local.get(target)
        check(tuple(op, 4) && readyOwned.has(owner) && admittedKey(key) && (!ownedSymbolBinding(key) || symbols.get(ownedSymbolBinding(key)) === 'symbol') && binding?.own &&
          readyOwned.has(target) && binding.cell.ownedCallable, 'Invalid owned method installation')
        methodSlots.install(owner, key, binding.cell.ownedArity)
        continue
      }
      if (ownedMethods && op[0] === 'owned-method-extract') {
        const [_, alias, owner, key] = op, arity = slotArity(owner, key)
        check(!init.has(alias) && admittedKey(key) && arity, 'Invalid owned method extraction')
        const cell = local.get(alias).cell
        cell.ownedCallable = true
        cell.ownedArity = arity
        init.add(alias)
        readyOwned.add(alias)
        continue
      }
      if (ownedAliases && op[0] === 'owned-record-alias') {
        check(!init.has(op[1]) && local.get(op[2])?.own && readyOwned.has(op[2]), 'Invalid owned alias source')
        init.add(op[1])
        if (readyArrays.has(op[2])) readyArrays.add(op[1])
        local.get(op[1]).cell.ownedCallable = local.get(op[2]).cell.ownedCallable
        local.get(op[1]).cell.ownedArity = local.get(op[2]).cell.ownedArity
        if (local.get(op[2]).cell.ownedDefaults) local.get(op[1]).cell.ownedDefaults = true
        if (ownedPrototypes) methodSlots.alias(op[1], op[2])
        readyOwned.add(op[1])
        continue
      }
      if (ownedRecords && op[0] === 'owned-record-iife') {
        const owned = local.get(op[1])
        check(tuple(op, 4) && owned?.own && owned.cell.ownedRecord &&
          (op[2] === 'existing' && readyOwned.has(op[1]) || op[2] === 'ensure' &&
            (['callable', 'ordinary'].includes(owned.cell.ownedRecord) || owned.cell.ownedRecord === 'var' && init.has(op[1]))) && validOwnedProgram(op[3], ownedNested),
        'Invalid owned lexical record call')
        readyOwned.add(op[1])
        continue
      }
      if (op[0] === 'dynamic-import' || op[0] === 'dynamic-import-catch' || op[0] === 'dynamic-import-join') continue // Entire instruction validated above.
      if (op[0] === 'hoist-default-callable' || op[0] === 'eval-default-callable') {
        const target = callableBinding(op)
        check(isDefaultCallableFormat(plan.format) && local.get(target)?.own &&
          local.get(target).cell.callable === op[0] && !init.has(target), 'Invalid default callable initialization')
        check(!usesUnshadowedUndefined(op[1]) || !local.has('undefined') && !nsSources.has('undefined') &&
          !scopedJson.includes('undefined'), 'Expected the unshadowed undefined identifier')
        if (op[1]?.[0] === 'factory-call') {
          check(local.get(op[1][1])?.own && local.get(op[1][1]).cell.factory === 'factory-create' && init.has(op[1][1]), 'Expected previously initialized owned factory')
        } else if (ordinaryCallees(op[1]).length) {
          const depths = ordinaryCallSites(op[1]).map(([n, arity, tuple, missingFirst, nullableArg, resultType, restCall, explicitSecond]) => init.has(n) && local.get(n)?.own &&
            ordinarySiteMatches(local.get(n).cell, arity, tuple, missingFirst, nullableArg, resultType, restCall, explicitSecond) ? local.get(n).cell.ordinaryDepth : null)
          const depth = ordinaryCallDepth(op[1], depths)
          const budget = ordinaryCallBudget(op[1], ordinaryCallees(op[1]).map(n => local.get(n)?.cell.ordinaryBudget))
          check(depth && budget, 'Expected previously initialized ordinary callee within depth 4')
          Object.assign(local.get(target).cell, { ordinaryDepth: depth, ordinaryBudget: budget })
        } else if (isBoundedOrdinaryLeaf(op[1]) || isBoundedExpressionBody(op[1])) {
          Object.assign(local.get(target).cell, { ordinaryDepth: ordinaryCallDepth(op[1]), ordinaryBudget: ordinaryCallBudget(op[1]) })
        } else if (op[1]?.[0] === 'closure-choice') {
          const [_, selector, , ...arms] = op[1]
          check(local.get(selector)?.own && !local.get(selector).cell.mutable && init.has(selector) &&
            m.steps.some(([tag, n, operand]) => tag === 'init' && n === selector && operand?.[0] === 'number') &&
            arms.every(n => local.get(n)?.own && init.has(n) && !local.get(n).cell.asyncClosure &&
              m.steps.some(([tag, descriptor, dest]) => tag === 'eval-default-callable' && dest === n && descriptor?.[0] === 'factory-call')),
          'Expected own initialized scalar and synchronous factory closures')
        } else if (op[1]?.[0] === 'capture') {
          const captured = local.get(op[1][1])
          check(captured?.own && !captured.cell.mutable && !captured.cell.callable && captured.cell !== local.get(target).cell &&
            m.steps.some(([tag, name, operand]) => tag === 'init' && name === op[1][1] && operand?.[0] === 'number'),
          'Expected own immutable scalar capture')
        }
        init.add(target)
      } else if (op[0] === 'async-closure-write') {
        const dest = local.get(op[1]), fn = local.get(op[2])
        check(namespaceGraph && (fn?.cell.parameterizedClosure ? tuple(op, 4) && number(op[3]) : tuple(op, 3)) && dest?.own && dest.cell.mutable && !dest.cell.callable &&
          fn?.own && fn.cell.asyncClosure && init.has(op[1]) && init.has(op[2]), 'Invalid owned awaited closure assignment')
      } else if (op[0] === 'write-default-callable') {
        const binding = local.get(op[1])
        check(isDefaultCallableFormat(plan.format) && tuple(op, 3) && name(op[1]) && number(op[2]) &&
          binding?.own && binding.cell.mutable && binding.cell.callable === 'hoist-default-callable',
        'Invalid defining-module callable write')
      } else if (op[0] === 'namespace-write-catch') {
        check(plan.format === namespaceReflectionGraphFormat && tuple(op, 4) && ns.has(op[1]) &&
          exportedName(op[2]) && number(op[3]), 'Invalid caught namespace assignment')
      } else if (op[0] === 'pending-group-open' || op[0] === 'pending-group-await') {
        check((plan.format === pendingGroupsGraphFormat || plan.format === pendingOverlapRejectionGraphFormat) && (op[0] === 'pending-group-open' || ++pauses <= 2),
          'Invalid pending group instruction')
      } else if (op[0] === 'promise-pending-bounded-await') {
        check(pendingAggregateSpec(op) && (plan.format === pendingBoundedGraphFormat ? ++pauses === 1 :
          plan.format === pendingSequenceGraphFormat && op[2] === 2 && ++pauses <= 2), 'Invalid bounded pending aggregate await')
      } else if (op[0] === 'promise-pending-race-await' || op[0] === 'promise-pending-any-await' || op[0] === 'promise-pending-all-await' || op[0] === 'promise-pending-all-settled-await') {
        check(plan.format === (op[0] === 'promise-pending-all-settled-await' ? pendingAllSettledGraphFormat : op[0] === 'promise-pending-all-await' ? pendingAllGraphFormat : op[0] === 'promise-pending-any-await' ? pendingAnyGraphFormat : pendingRaceGraphFormat) && tuple(op, 1) && ++pauses === 1, 'Invalid pending race await')
      } else if (op[0] === 'promise-all-await' || op[0] === 'promise-race-await' || op[0] === 'promise-all-settled-await' || op[0] === 'promise-any-await') {
        check(plan.format === (op[0] === 'promise-any-await' ? intrinsicAnyGraphFormat : op[0] === 'promise-all-settled-await' ? intrinsicAllSettledGraphFormat : op[0] === 'promise-race-await' ? intrinsicRaceGraphFormat : intrinsicAllGraphFormat) && tuple(op, 2) && isTwoSettledScalarInputs(op[1], op[0] === 'promise-all-settled-await' || op[0] === 'promise-any-await') &&
          ++pauses === 1, 'Invalid intrinsic all await')
      } else if (op[0] === 'promise-finally-await') {
        check(plan.format === intrinsicFinallyGraphFormat && tuple(op, 4) && typeof op[1] === 'boolean' &&
          number(op[2]) && isScalarFinalizer(op[3]) && ++pauses === 1, 'Invalid intrinsic finally await')
      } else if(op[0]==='promise-computed-aggregate-bind'){
        check(computedAggregate&&tuple(op,5)&&local.get(op[1])?.own&&!init.has(op[1])&&
          validComputedAggregateProgram(op[4],op[2],op[3])&&++pauses<=2,'Invalid computed aggregate binding')
        init.add(op[1])
      } else if(op[0]==='promise-computed-all-bind'){
        check(computedAll&&tuple(op,4)&&local.get(op[1])?.own&&!init.has(op[1])&&validComputedAll(op[2])&&[0,1].includes(op[3])&&++pauses<=2,
          'Invalid computed Promise.all binding')
        init.add(op[1])
      } else if(op[0]==='promise-owned-thenable-await'){
        check(ownedThenable&&tuple(op,3)&&local.get(op[1])?.own&&!init.has(op[1])&&validOwnedThenable(op[2],ownedThenProperty,ownedNestedThenable)&&(!ownedThenProperty||ownedThenableKind(op[2])!=='method')&&++pauses<=2,
          'Invalid owned thenable binding')
        init.add(op[1])
      } else if (op[0] === 'promise-chain-await') {
        if(intrinsicDynamicDag)intrinsicAwaitOwners.add(m.url)
        check(tuple(op, 4) && typeof op[1] === 'boolean' && number(op[2]) &&
          (intrinsicDynamicDag ? (isBoundedScalarChain(op[3]) || deferredCondensation && isAdoptingScalarChain(op[3], true)) : intrinsicSiblings ? (isBoundedScalarChain(op[3]) || isAdoptingScalarChain(op[3], true)) : plan.format === intrinsicChainGraphFormat ? isTwoStageScalarChain(op[3]) :
            plan.format === boundedChainGraphFormat ? isBoundedScalarChain(op[3]) :
            (plan.format === adoptingChainGraphFormat || plan.format === adoptingOutcomeGraphFormat) &&
            isAdoptingScalarChain(op[3], plan.format === adoptingOutcomeGraphFormat)) && ++pauses <= (intrinsicSiblings || intrinsicDynamicDag ? 2 : 1), 'Invalid intrinsic chain await')
      } else if (op[0] === 'promise-branch-await') {
        check(plan.format === intrinsicBranchGraphFormat && tuple(op, 5) &&
          typeof op[1] === 'boolean' && number(op[2]) && isScalarReaction(op[3]) &&
          isScalarReaction(op[4]) && ++pauses === 1, 'Invalid intrinsic branch await')
      } else if (op[0] === 'promise-then-await') {
        check(plan.format === intrinsicThenGraphFormat && tuple(op, 4) &&
          typeof op[1] === 'boolean' && number(op[2]) && number(op[3]) && ++pauses === 1, 'Invalid intrinsic then await')
      } else if (op[0] === 'promise-bind-await' || op[0] === 'promise-bind-chain-await' || op[0] === 'promise-bind-projection-await') {
        const [, mode, target, ok, scalar, chain] = op
        const projection = op[0] === 'promise-bind-projection-await'
        const scoped = projection ? [intrinsicBindStatusGraphFormat, intrinsicBindProjectionGraphFormat].includes(plan.format) && tuple(op, 5) &&
          bindingProjectionMode(ok, scalar, plan.format === intrinsicBindStatusGraphFormat) : op[0] === 'promise-bind-chain-await' ? tuple(op, 6) &&
          (plan.format === intrinsicBindAdoptionGraphFormat ? isAdoptingScalarChain(chain, true) :
            plan.format === intrinsicBindChainGraphFormat && isBoundedScalarChain(chain)) : [intrinsicBindGraphFormat, intrinsicBindNullGraphFormat].includes(plan.format) && tuple(op, 5)
        check(scoped && local.get(target)?.own &&
          local.get(target).cell.mutable && (projection || typeof ok === 'boolean' && (plan.format === intrinsicBindNullGraphFormat ? scalar === null : number(scalar))) && ++pauses === 1,
          'Invalid intrinsic awaited binding')
        if (mode === 'init') {
          check(local.get(target).cell.exported && !init.has(target), 'Invalid awaited initialization provenance')
          init.add(target)
        } else check(mode === 'write' && init.has(target), 'Awaited assignment requires prior initialization')
      } else if(op[0]==='dynamic-import-catch-bound'){
        check(intrinsicDynamic&&!init.has(op[1]),'Duplicate opaque imported binding')
        init.add(op[1])
      } else if(op[0]==='module-source-error'){
        check(intrinsicDynamic&&!intrinsicDynamicDag&&tuple(op,2)&&typeof op[1]==='string'&&/^[A-Za-z0-9 ]{1,48}$/.test(op[1])&&
          intrinsicAwaitOwners.has(m.url)&&!intrinsicErrorOwners.has(m.url),'Invalid bounded module evaluation error')
        intrinsicErrorOwners.add(m.url)
      } else if (op[0] === 'promise-await') {
        if(intrinsicDynamic){check(!intrinsicDynamicDag&&op[1]===true,'Expected fulfilled intrinsic target await');intrinsicAwaitOwners.add(m.url)}
        check((cursorResume || ownedResume || ownedIntrinsicComposition || intrinsicDynamic || plan.format === intrinsicPromiseGraphFormat) && tuple(op, 3) &&
          typeof op[1] === 'boolean' && number(op[2]) && ++pauses <= (ownedResume||1), 'Invalid intrinsic promise await')
      } else if (op[0] === 'pause') {
        check(!intrinsicDynamic && !intrinsicSiblings && plan.format !== intrinsicPromiseGraphFormat && plan.format !== intrinsicBindNullGraphFormat && plan.format !== intrinsicBindGraphFormat && plan.format !== intrinsicBindChainGraphFormat && plan.format !== intrinsicBindAdoptionGraphFormat && plan.format !== intrinsicBindStatusGraphFormat && plan.format !== intrinsicBindProjectionGraphFormat && plan.format !== intrinsicThenGraphFormat && plan.format !== intrinsicBranchGraphFormat && plan.format !== intrinsicChainGraphFormat && plan.format !== boundedChainGraphFormat && plan.format !== adoptingChainGraphFormat && plan.format !== adoptingOutcomeGraphFormat && plan.format !== intrinsicFinallyGraphFormat && plan.format !== intrinsicAllGraphFormat && plan.format !== intrinsicRaceGraphFormat && plan.format !== intrinsicAllSettledGraphFormat && plan.format !== intrinsicAnyGraphFormat && plan.format !== pendingRaceGraphFormat && plan.format !== pendingAnyGraphFormat && plan.format !== pendingAllGraphFormat && plan.format !== pendingAllSettledGraphFormat && plan.format !== pendingBoundedGraphFormat && plan.format !== pendingSequenceGraphFormat && plan.format !== pendingGroupsGraphFormat && plan.format !== pendingOverlapRejectionGraphFormat && (asynchronous || dynamic) && tuple(op, 2) && (op[1] === 0 || op[1] === 1) && ++pauses <= (queued && !paired && !ring ? 8 : 1),
          'Exceeded bounded awaits for this async profile')
      } else if (op[0] === 'observe') {
        check(tuple(op, 2))
        if (!namespaceGraph && op[1]?.[0] === 'call-namespace-default') {
          check(namespaceCallable && tuple(op[1], 2) && Array.isArray(op[1][1]) && op[1][1].length >= 2 &&
            resolvePath(op[1][1], owner).callable, 'Expected bounded callable through namespace')
        } else if (!namespaceGraph && op[1]?.[0] === 'call-default') {
          const binding = local.get(op[1][1])
          check(isDefaultCallableFormat(plan.format) && tuple(op[1], 2) && name(op[1][1]) &&
            binding?.cell.callable && (!binding.own || binding.cell.callable === 'hoist-default-callable'),
          'Expected a local declaration or imported default callable')
        } else if (['import-meta-url', 'import-meta-same'].includes(op[1]?.[0])) {
          check(plan.format === importMetaGraphFormat && tuple(op[1], 1), 'Invalid import.meta observation')
        } else checkValue(op[1])
      } else {
        check(tuple(op, 3) && (bindingName(op[1]) || (namespaces && op[0] === 'init' && op[1] === 'default')) && local.get(op[1])?.own && !local.get(op[1]).cell.importIdentity && !local.get(op[1]).cell.ownedRecord, 'Invalid assignment target')
        if (op[0] === 'init') {
          check(!init.has(op[1]), 'Duplicate initialization')
          init.add(op[1])
        } else {
          check(op[0] === 'write' && local.get(op[1]).cell.mutable && !local.get(op[1]).cell.callable, 'Invalid write')
        }
        checkValue(op[2])
      }
    }
    if(ownedQueuedAsync)check(asyncDirect.complete(),'Missing required queued async generator controls')
    check(init.size === m.bindings.length, 'Missing initialization')
  }
  let deferredComponent
  if(intrinsicDynamic){
    const [target]=intrinsicTargets
    const reaches=(from,to)=>{const queue=[from], seen=new Set();while(queue.length){
      const next=queue.shift(); if(next===to)return true
      if(!seen.has(next)){seen.add(next);queue.push(...dependencies(graph.get(next).m))}
    }return false}
    const subtree=eagerDeferredIntrinsic?describeEagerDeferredIntrinsicDag(plan.entry,intrinsicRequests,plan.modules):sharedIntrinsicDag?describeSharedDeferredIntrinsicDag(plan.entry,intrinsicRequests,plan.modules):intrinsicDynamicDag&&describeDeferredIntrinsicDag(plan.entry,target,intrinsicOwners,plan.modules,{closedPair:deferredCondensation})
    deferredComponent=subtree?.component
    check(intrinsicTargets.size===(sharedIntrinsicDag?2:1)&&(intrinsicDynamicDag ?
      subtree&&intrinsicAwaitOwners.size===subtree.owners.length&&subtree.owners.every(owner=>intrinsicAwaitOwners.has(owner)) :
      validIntrinsicImportJoin(plan.entry,target,intrinsicOwners,intrinsicAwaitOwners,reaches)),
      'Expected two independent and one late importer of one intrinsically awaited bundle target')
  }
  if (intrinsicSiblings) check(pauses === 2 && (intrinsicDependencyDag ?
    describeIntrinsicDependencyGraph(plan.entry, plan.modules, { closedPair: intrinsicCondensation, ownedThenable, ownedThenProperty, ownedNestedThenable, computedAll, computedAggregate }) : intrinsicSiblingTopology(plan.entry, plan.modules, competingSiblings)),
    intrinsicCondensation ? 'Invalid intrinsic condensation topology' : intrinsicDependencyDag ? 'Invalid intrinsic dependency DAG topology' : 'Invalid intrinsic sibling DAG topology')
  if (paired || ring) cycleDependencies(graph, plan.entry, pauses, ring ? 3 : 2, ring ? 8 : 2)
  else if (!chord && !intrinsicCondensation && (ownedRecords || asynchronous || dynamic)) {
    if (dynamic && plan.format !== dynamicBlockedGraphFormat) {
      for (const { m } of graph.values()) {
        check(!dependencies(m).includes(plan.entry), 'Dynamic profile forbids static dependencies on entry')
      }
    }
    const active = new Set(), done = new Set()
    const dfs = (url) => {
      check(!active.has(url), dynamic ? 'Dynamic profile requires acyclic static requests' : 'Async cycles unsupported')
      if (done.has(url)) return
      active.add(url)
      for (const dep of dependencies(graph.get(url).m)) {
        if (active.has(dep) && deferredComponent?.members.includes(url) && deferredComponent.members.includes(dep)) continue
        dfs(dep)
      }
      active.delete(url)
      done.add(url)
    }
    for (const url of graph.keys()) dfs(url)
  }
  return { graph, namespaceBindings, resolvePath }
}

// Not a general SCC evaluator: only one closed directed ring of selected
// width. Cut the sole DFS back edge; outsiders wait for CycleRoot.
function cycleDependencies(graph, entry, pauses, minSize, maxSize = minSize) {
  const reach = (start) => {
    const seen = new Set()
    const visit = (url) => {
      if (seen.has(url)) return
      seen.add(url)
      for (const dep of dependencies(graph.get(url).m)) visit(dep)
    }
    visit(start)
    return seen
  }
  const reached = reach(entry)
  const reachability = new Map([...graph.keys()].map((url) => [url, reach(url)]))
  const peers = new Map()
  for (const [url, seen] of reachability) {
    check(!dependencies(graph.get(url).m).includes(url), 'Self cycle unsupported')
    const reciprocal = [...seen].filter((dep) => dep !== url && reachability.get(dep).has(url))
    check(reciprocal.length === 0 || (reciprocal.length >= minSize - 1 && reciprocal.length <= maxSize - 1), 'Unsupported SCC width')
    if (reciprocal.length) peers.set(url, reciprocal)
  }
  const size = peers.size
  check(size >= minSize && size <= maxSize && [...peers.values()].every((p) => p.length === size - 1) && pauses === 1, 'Expected one closed SCC and one modeled await')
  const root = [...reached].find((url) => peers.has(url))
  check(root, 'Closed SCC must be reachable')
  const walk = new Set()
  let member = root, last
  do {
    check(peers.has(member) && !walk.has(member), 'SCC must be one simple directed ring')
    walk.add(member)
    last = member
    const local = dependencies(graph.get(member).m)
    check(local.length === 1 && peers.has(local[0]), size === 2 ? 'Paired SCC must be closed' : 'Ring SCC must be closed')
    member = local[0]
  } while (member !== root)
  check(walk.size === size, 'Incomplete SCC ring')
  check([...walk].some((url) => graph.get(url).m.steps.some((op) => op[0] === 'pause')),
    'Modeled await must be in SCC')
  return (m) => m.url === last ? [] : walk.has(m.url) ? dependencies(m) :
    dependencies(m).map((dep) => walk.has(dep) ? root : dep)

}

export function runStaticGraph(plan) {
  check(plan?.format === staticGraphFormat || (plan?.format === reexportGraphFormat || plan?.format === namespaceGraphFormat || plan?.format === explicitRequestsGraphFormat || plan?.format === namespaceExportsGraphFormat || plan?.format === quotedNamespaceExportsGraphFormat || plan?.format === unicodeNamespaceExportsGraphFormat || plan?.format === namespaceReflectionGraphFormat || plan?.format === importMetaGraphFormat || plan?.format === defaultCallableGraphFormat || plan?.format === namespaceCallableGraphFormat), 'Expected synchronous artifact')
  const { graph, resolvePath } = link(plan)
  const visiting = new Set(), evaluated = new Set(), trace = [], meta = createImportMetaRegistry()
  if (isDefaultCallableFormat(plan.format)) {
    // Link has validated all declarations and requests. Initialize only
    // instantiated, reachable function declaration cells before any body.
    const seen = new Set()
    function instantiate(url) {
      if (seen.has(url)) return
      seen.add(url)
      const { m, local } = graph.get(url)
      for (const dep of dependencies(m)) instantiate(dep)
      const op = m.steps.find(([tag]) => tag === 'hoist-default-callable')
      if (op) Object.assign(local.get(callableBinding(op)).cell, { initialized: true, value: op[1] })
    }
    instantiate(plan.entry)
  }
  const read = (cell) => {
    if (!cell.initialized) throw new ReferenceError('TDZ')
    return cell.value
  }
  const run = (url) => {
    if (evaluated.has(url) || visiting.has(url)) return
    visiting.add(url)
    const owner = graph.get(url)
    const { m, local, ns } = owner
    for (const dep of dependencies(m)) run(dep)
    const evaluate = ([tag, x, member]) => {
      // A closed nullary function is represented by its validated literal
      // return. Reading the callable cell still observes its lifecycle.
      if (tag === 'call-default') return read(local.get(x).cell)
      if (tag === 'call-namespace-default') return read(resolvePath(x, owner))
      if (tag === 'import-meta-url') return meta.readUrl(url)
      if (tag === 'import-meta-same') return meta.same(url, url)
      if (tag === 'namespace-keys') {
        const bindings = ns.get(x), keys = [...bindings.keys()].sort()
        // Object.keys queries each enumerable own descriptor. Namespace
        // descriptors read the live cell, including possible TDZ failure.
        for (const key of keys) read(bindings.get(key))
        return keys.join(',')
      }
      if (tag === 'namespace-path') return read(resolvePath(x, owner))
      if (tag === 'namespace-identical') return resolvePath(x, owner) === resolvePath(member, owner)
      if (tag === 'namespace-has') return ns.get(x).has(member)
      if (tag === 'namespace-get') return read(ns.get(x).get(member))
      return tag === 'number' ? x : read(local.get(x).cell)
    }
    for (const [tag, a, b] of m.steps) {
      if (tag === 'hoist-default-callable') continue
      if (tag === 'eval-default-callable') {
        Object.assign(local.get('default').cell, { initialized: true, value: a })
      } else if (tag === 'write-default-callable') {
        const cell = local.get(a).cell
        read(cell)
        cell.value = b
      } else if (tag === 'namespace-write-catch') {
        // Module namespace [[Set]] returns false for every property; in an
        // ESM strict assignment this becomes TypeError, with no cell write.
        try {
          throw new TypeError('Module namespace is read-only')
        } catch (error) {
          trace.push([url, error instanceof TypeError])
        }
      } else if (tag === 'observe') trace.push([url, evaluate(a)])
      else {
        const next = evaluate(b)
        const cell = local.get(a).cell
        if (tag === 'write') read(cell)
        cell.value = next
        cell.initialized = true
      }
    }
    evaluated.add(url)
    visiting.delete(url)
  }
  try {
    run(plan.entry)
    return { status: 'ok', trace }
  } catch (e) {
    if (!(e instanceof ReferenceError) || e.message !== 'TDZ') throw e
    return { status: 'ReferenceError', trace }
  }
}

// Closed microtask model: bounded fixture awaits enqueue deterministic jobs. Dependencies
// start in requested order; ready synchronous siblings still run. No actual
// host job loading, Promise assimilation, or untrusted code is performed.
export function runAsyncGraph(plan) {
  check(plan?.format === asyncGraphFormat || plan?.format === queuedGraphFormat || plan?.format === asyncNamespaceGraphFormat || plan?.format === pairedCycleGraphFormat || plan?.format === ringCycleGraphFormat, 'Expected async artifact')
  const { graph } = link(plan)
  const deps = plan.format === pairedCycleGraphFormat ? cycleDependencies(graph, plan.entry, 1, 2) :
    plan.format === ringCycleGraphFormat ? cycleDependencies(graph, plan.entry, 1, 3, 8) : dependencies
  const modules = new Map(), jobs = [], trace = [], ready = new Set()
  let order = 0, inJob = false
  for (const url of graph.keys()) modules.set(url, { status: 'new', next: 0, parents: [] })
  const read = (cell) => {
    if (!cell.initialized) throw new ReferenceError('TDZ')
    return cell.value
  }
  function finish(url, status) {
    const state = modules.get(url)
    state.status = status
    for (const parent of state.parents) advance(parent)
  }
  function execute(url) {
    const state = modules.get(url)
    const { m, local, ns } = graph.get(url)
    const evaluate = ([tag, value, member]) => {
      if (tag === 'namespace-has') return ns.get(value).has(member)
      if (tag === 'namespace-get') return read(ns.get(value).get(member))
      return tag === 'number' ? value : read(local.get(value).cell)
    }
    try {
      while (state.next < m.steps.length) {
        const [tag, a, b] = m.steps[state.next++]
        if (tag === 'pause') {
          state.status = 'paused'
          jobs.push(() => a === 0 ? finish(url, 'FixtureRejection') : execute(url))
          return
        }
        if (tag === 'observe') trace.push([url, evaluate(a)])
        else {
          const next = evaluate(b)
          const cell = local.get(a).cell
          if (tag === 'write') read(cell)
          cell.value = next
          cell.initialized = true
        }
      }
    } catch (e) {
      if (!(e instanceof ReferenceError) || e.message !== 'TDZ') throw e
      finish(url, 'ReferenceError')
      return
    }
    finish(url, 'ok')
  }
  function advance(url) {
    const state = modules.get(url)
    if (state.status !== 'waiting') return
    const statuses = deps(graph.get(url).m).map((dep) => modules.get(dep).status)
    const error = statuses.find((s) => s === 'FixtureRejection' || s === 'ReferenceError')
    if (error) finish(url, error)
    else if (statuses.every((s) => s === 'ok')) {
      if (inJob) ready.add(url)
      else execute(url)
    }
  }
  function start(url) {
    const state = modules.get(url)
    if (state.status !== 'new') return
    state.status = 'starting'
    for (const dep of new Set(deps(graph.get(url).m))) {
      modules.get(dep).parents.push(url)
      start(dep)
      // A synchronous abrupt completion aborts dependency traversal; an
      // awaited rejection remains pending until its job runs.
      const outcome = modules.get(dep).status
      if (outcome === 'ReferenceError') { finish(url, outcome); return }
    }
    state.status = 'waiting'
    state.order = order++
    advance(url)
  }
  start(plan.entry)
  for (const job of jobs) {
    inJob = true
    job()
    while (ready.size) {
      const url = [...ready].sort((a, b) => modules.get(a).order - modules.get(b).order)[0]
      ready.delete(url)
      if (modules.get(url).status === 'waiting') execute(url)
    }
    inJob = false
  }
  const { status } = modules.get(plan.entry)
  check(status === 'ok' || status === 'FixtureRejection' || status === 'ReferenceError', 'Incomplete async graph')
  return { status, trace }
}

// The only resolver is lookup of a validated literal in the admitted bundle.
// Entry-local imports are treated as explicit scheduling boundaries. No host
// gets called to load source or execute an arbitrary JavaScript function.
export function runDynamicGraph(plan) {
  check(plan?.format === dynamicGraphFormat, 'Expected literal dynamic import artifact')
  const { graph, namespaceBindings } = link(plan)
  check([...graph.values()].every(({ m }) => !m.steps.some(([tag]) => tag === 'pause')),
    'Queued dynamic imports require the linked envelope reader')
  const trace = [], evaluated = new Set(), namespaceCache = new Map(), loading = new Set()
  const read = (cell) => {
    if (!cell.initialized) throw new ReferenceError('TDZ')
    return cell.value
  }
  function run(url) {
    if (evaluated.has(url)) return
    if (loading.has(url)) throw new TypeError('Dynamic cycle unsupported')
    loading.add(url)
    const { m, local, ns, dynamicAliases } = graph.get(url)
    const namespaceOf = (alias) => {
      if (ns.has(alias)) return ns.get(alias)
      const loaded = dynamicAliases.get(alias)
      if (!loaded) throw new ReferenceError('TDZ')
      return loaded
    }
    const evaluate = ([tag, a, b]) => {
      if (tag === 'namespace-same') return namespaceOf(a) === namespaceOf(b)
      if (tag === 'namespace-has') return namespaceOf(a).has(b)
      if (tag === 'namespace-get') {
        const cell = namespaceOf(a).get(b)
        return cell ? read(cell) : undefined
      }
      return tag === 'number' ? a : read(local.get(a).cell)
    }
    for (const dep of dependencies(m)) run(dep)
    for (const [tag, a, b] of m.steps) {
      if (tag === 'dynamic-import') {
        if (!graph.has(b)) {
          const error = new TypeError('Missing bundle module')
          error.code = 'BUNDLE_MODULE_NOT_FOUND'
          throw error
        }
        run(b)
        if (!namespaceCache.has(b)) namespaceCache.set(b, namespaceBindings(b))
        dynamicAliases.set(a, namespaceCache.get(b))
      } else if (tag === 'observe') trace.push([url, evaluate(a)])
      else {
        const value = evaluate(b), cell = local.get(a).cell
        if (tag === 'write') read(cell)
        cell.value = value
        cell.initialized = true
      }
    }
    loading.delete(url)
    evaluated.add(url)
  }
  try {
    run(plan.entry)
    return { status: 'ok', trace }
  } catch (error) {
    if (error?.code === 'BUNDLE_MODULE_NOT_FOUND') return { status: 'ModuleNotFound', trace }
    if (error instanceof ReferenceError && error.message === 'TDZ') return { status: 'ReferenceError', trace }
    if (error instanceof TypeError && error.message === 'Dynamic cycle unsupported') return { status: 'UnsupportedDynamicCycle', trace }
    throw error
  }
}

// Legacy reader adapter: export resolved cell identity and namespaces without
// exposing the mutable cells themselves. Only overlapping queued profiles
// are admitted; non-overlapping profiles cannot silently change semantics.
export function describeLinkedModuleOverlap(plan, { syncOpen = false } = {}) {
  check((syncOpen && plan?.format === namespaceGraphFormat) || !syncOpen && ([asyncFromSyncGraphFormat, asyncIteratorGraphFormat, resumableIteratorGraphFormat, loopUnionCatchGraphFormat, loopSymbolCatchGraphFormat, loopRecordCatchGraphFormat, loopGroundCatchGraphFormat, loopSpecialCatchGraphFormat, loopExactCatchGraphFormat, loopMixedCatchGraphFormat, loopOwnedErrorGraphFormat, loopAwaitCatchFinallyGraphFormat, loopCatchFinallyGraphFormat, loopDoubleAwaitFinallyGraphFormat, loopNestedFinallyGraphFormat, loopAwaitFinallyGraphFormat, loopFinallyGraphFormat, loopGraphFormat, cursorGraphFormat, ownedRecordGraphFormat, ownedRecordAliasGraphFormat, ownedRecordNestedGraphFormat, ownedRecordCallableGraphFormat, ownedRecordOrdinaryGraphFormat, ownedRecordMethodGraphFormat, ownedRecordArgumentGraphFormat, ownedRecordPrototypeGraphFormat, ownedRecordAccessorGraphFormat, ownedRecordSetterGraphFormat, ownedRecordUpdateGraphFormat, ownedRecordClassGraphFormat, ownedClassArrayCompositionGraphFormat, ownedLocalClassArrayCompositionGraphFormat, ownedIntrinsicClassArrayCompositionGraphFormat, ownedMultiResumeClassArrayGraphFormat, ownedResumableClassArrayGraphFormat, ownedImportedConstructorGraphFormat, ownedRecordDerivedGraphFormat, ownedRecordSuperGraphFormat, ownedRecordPrivateGraphFormat, ownedRecordDerivedPrivateGraphFormat, ownedRecordKeyGraphFormat, ownedRecordOwnKeysGraphFormat, ownedRecordDescriptorGraphFormat, ownedRecordIntegrityGraphFormat, ownedRecordArrayGraphFormat, ownedRecordArraySpreadGraphFormat, ownedRecordArrayDefaultsGraphFormat, ownedRecordArrayBindingGraphFormat, ownedArrayForOfGraphFormat, ownedIteratorGraphFormat, ownedGeneratorIteratorGraphFormat, ownedGeneratorDirectGraphFormat, ownedAsyncGeneratorGraphFormat, ownedAsyncCompletionGraphFormat, ownedQueuedAsyncGraphFormat, ownedQueuedAsyncTapesGraphFormat].includes(plan?.format) || plan?.format === intrinsicCondensationGraphFormat || plan?.format === ownedThenableGraphFormat || plan?.format === ownedThenPropertyGraphFormat || plan?.format === ownedNestedThenableGraphFormat || plan?.format === computedAllGraphFormat || plan?.format === computedAggregateGraphFormat || plan?.format === intrinsicDependencyDagGraphFormat || plan?.format === intrinsicCompetingSiblingsGraphFormat || plan?.format === intrinsicSiblingsGraphFormat || plan?.format === namespaceGraphFormatV2 || plan?.format === namespaceAsyncGraphFormat || plan?.format === unicodeNamespaceExportsGraphFormat || plan?.format === quotedNamespaceExportsGraphFormat || plan?.format === namespaceExportsGraphFormat || isDefaultCallableFormat(plan?.format) || plan?.format === importMetaGraphFormat || plan?.format === asyncNamespaceGraphFormat || plan?.format === queuedGraphFormat || plan?.format === dynamicGraphFormat || plan?.format === dynamicCatchGraphFormat || plan?.format === dynamicJoinGraphFormat || plan?.format === dynamicBranchGraphFormat || plan?.format === dynamicIntrinsicBranchesGraphFormat || plan?.format === dynamicIntrinsicDagGraphFormat || plan?.format === dynamicSharedIntrinsicDagGraphFormat || plan?.format === dynamicIntrinsicCondensationGraphFormat || plan?.format === dynamicEagerDeferredIntrinsicGraphFormat || plan?.format === dynamicBlockedGraphFormat || plan?.format === pairedCycleGraphFormat || plan?.format === ringCycleGraphFormat || plan?.format === chordGraphFormat || plan?.format === parallelChordGraphFormat || plan?.format === twoChordGraphFormat || plan?.format === figureEightGraphFormat || plan?.format === structuralSccGraphFormat || plan?.format === asyncOpenSccGraphFormat || plan?.format === asyncOpenTwoSccGraphFormat || plan?.format === asyncOpenSiblingSccGraphFormat || plan?.format === asyncOpenDagSccGraphFormat || plan?.format === asyncOpenDependentSccGraphFormat || plan?.format === intrinsicPromiseGraphFormat || plan?.format === intrinsicBindNullGraphFormat || plan?.format === intrinsicBindGraphFormat || plan?.format === intrinsicBindChainGraphFormat || plan?.format === intrinsicBindAdoptionGraphFormat || plan?.format === intrinsicBindStatusGraphFormat || plan?.format === intrinsicBindProjectionGraphFormat || plan?.format === intrinsicThenGraphFormat || plan?.format === intrinsicBranchGraphFormat || plan?.format === intrinsicChainGraphFormat || plan?.format === boundedChainGraphFormat || plan?.format === adoptingChainGraphFormat || plan?.format === adoptingOutcomeGraphFormat || plan?.format === intrinsicFinallyGraphFormat || plan?.format === intrinsicAllGraphFormat || plan?.format === intrinsicRaceGraphFormat || plan?.format === intrinsicAllSettledGraphFormat || plan?.format === intrinsicAnyGraphFormat || plan?.format === pendingRaceGraphFormat || plan?.format === pendingAnyGraphFormat || plan?.format === pendingAllGraphFormat || plan?.format === pendingAllSettledGraphFormat || plan?.format === pendingBoundedGraphFormat || plan?.format === pendingSequenceGraphFormat || plan?.format === pendingGroupsGraphFormat || plan?.format === pendingOverlapRejectionGraphFormat), 'No linked successor adapter for this source profile')
  const { graph, namespaceBindings } = link(plan)
  const ids = new Map()
  for (const [url, { local }] of graph) {
    for (const [name, { cell, own }] of local) if (own) ids.set(cell, key(url, name))
  }
  const linkedRef = (cell) => cell.namespace ? ['namespace', cell.namespace] : ids.get(cell)
  // Compare export names, not the stringified tuple (a separator would
  // incorrectly order prefix names such as 'a' and 'a!').
  const names = (cells) => [...cells].map(([name, cell]) => [name, linkedRef(cell)])
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
  return [...graph].map(([url, { m, local, ns, nsSources, dynamicAliases }]) => ({
    url,
    requests: [...dependencies(m)],
    cells: [...local].filter(([, { own }]) => own).map(([, { cell }]) => [ids.get(cell), cell.mutable]).sort(),
    aliases: [...local].filter(([, { own }]) => !own).map(([name, { cell }]) => [name, linkedRef(cell)]).sort(),
    namespaces: [...nsSources].sort(),
    exports: names(namespaceBindings(url)),
    steps: m.steps.map(([tag, a, b, d, e, f, g, h, i]) => {
      const lowerSpreadElements = values => values.map(([kind, value]) => kind === 'owned-array-spread' ? [kind, ids.get(local.get(value).cell)] : value === undefined ? [kind] : [kind, value])
      const lowerKey = key => ownedSymbolBinding(key) ? ['owned-symbol-key', ids.get(local.get(key[1]).cell)] : key
      const lowerValue = ([kind, x, member, args]) => {
        if (kind === 'owned-reflect-define-data') return [kind, ids.get(local.get(x).cell), lowerKey(member), structuredClone(args)]
        if (kind === 'owned-is-extensible') return [kind, ids.get(local.get(x).cell)]
        if (kind === 'owned-descriptor-flag') return [kind, ids.get(local.get(x).cell), lowerKey(member), args]
        if (kind === 'owned-key-at-is') return [kind, ids.get(local.get(x).cell), member, lowerKey(args)]
        if (kind === 'owned-set' || kind === 'owned-update-add') return [kind, ids.get(local.get(x).cell), lowerKey(member), lowerValue(args)]
        if (kind === 'owned-member-call') return [kind, ids.get(local.get(x).cell), lowerKey(member),
          [ownedRecordArgumentGraphFormat, ownedRecordPrototypeGraphFormat, ownedRecordAccessorGraphFormat, ownedRecordSetterGraphFormat, ownedRecordUpdateGraphFormat, ownedRecordClassGraphFormat, ownedClassArrayCompositionGraphFormat, ownedLocalClassArrayCompositionGraphFormat, ownedIntrinsicClassArrayCompositionGraphFormat, ownedMultiResumeClassArrayGraphFormat, ownedResumableClassArrayGraphFormat, ownedImportedConstructorGraphFormat, ownedRecordDerivedGraphFormat, ownedRecordSuperGraphFormat, ownedRecordPrivateGraphFormat, ownedRecordDerivedPrivateGraphFormat, ownedRecordKeyGraphFormat, ownedRecordOwnKeysGraphFormat, ownedRecordDescriptorGraphFormat, ownedRecordIntegrityGraphFormat, ownedRecordArrayGraphFormat, ownedRecordArraySpreadGraphFormat, ownedRecordArrayDefaultsGraphFormat, ownedRecordArrayBindingGraphFormat, ownedArrayForOfGraphFormat, ownedIteratorGraphFormat, ownedGeneratorIteratorGraphFormat, ownedGeneratorDirectGraphFormat, ownedAsyncGeneratorGraphFormat, ownedAsyncCompletionGraphFormat, ownedQueuedAsyncGraphFormat, ownedQueuedAsyncTapesGraphFormat].includes(plan.format) ? args.map(tree => mapOwnedArgumentTree(tree, ref => ids.get(local.get(ref).cell))) : [...args]]
        if (kind === 'owned-path') return [kind, ids.get(local.get(x).cell), [...member]]
        if (kind === 'owned-generator-result-get') return [kind, ids.get(local.get(x).cell), member]
        if (kind === 'owned-spread-call') return [kind, ids.get(local.get(x).cell), member.map(a => a[0] === 'owned-property' ? lowerValue(a) : lowerSpreadElements([a])[0])]
        if (kind === 'owned-call' && Array.isArray(member)) return [kind, ids.get(local.get(x).cell), [...member]]
        if (kind === 'owned-call' || kind === 'owned-property') return [kind, ids.get(local.get(x).cell), lowerKey(member)]
        if (kind === 'owned-string') return [kind, x]
        if (kind === 'json-count') return [kind, x]
        if (kind === 'namespace-keys') return [kind, x]
        if (kind === 'namespace-path' || kind === 'call-namespace-default') return [kind, [...x]]
        if (kind === 'namespace-identical') return [kind, [...x], [...member]]
        if (kind === 'closure-identical') return nsSources.has(x) ?
          ['namespace-identical', [x], [member]] : [kind, ids.get(local.get(x).cell), ids.get(local.get(member).cell)]
        if (kind === 'call-recursive') return [kind, ids.get(local.get(x).cell), member]
        if (kind === 'call-default') return [kind, ids.get(local.get(x).cell)]
        if (kind === 'import-meta-url' || kind === 'import-meta-same') return [kind]
        if (kind === 'number') return ['number', x]
        if (kind === 'binding') return ['cell', ids.get(local.get(x).cell)]
        if (kind === 'namespace-same') return ['deferred-same', x, member]
        if (kind === 'import-cell-identical') return [kind, ids.get(local.get(x).cell), ids.get(local.get(member).cell)]
        if (dynamicAliases.has(x) && (kind === 'namespace-get' || kind === 'namespace-has')) {
          return [kind === 'namespace-get' ? 'deferred-member' : 'deferred-has', x, member]
        }
        if (kind === 'namespace-has') return ['boolean', ns.get(x).has(member)]
        check(kind === 'namespace-get', 'No operand adapter')
        return ['cell', ids.get(ns.get(x).get(member))]
      }
      if (tag === 'hoist-default-callable' || tag === 'eval-default-callable') return [tag, ids.get(local.get(b ?? 'default').cell), a?.[0] === 'capture' ? ['capture', ids.get(local.get(a[1]).cell)] :
        a?.[0] === 'factory-call' ? ['factory-call', ids.get(local.get(a[1]).cell), a[2]] :
        a?.[0] === 'bounded-ordinary-expression' ? [a[0], lowerOrdinaryTree(a[1], n => ids.get(local.get(n).cell)), ...a.slice(2)] :
        a?.[0] === 'bounded-ordinary-choice' ? [a[0], a[1], ids.get(local.get(a[2]).cell), a[3], ids.get(local.get(a[4]).cell), a[5]] :
        a?.[0] === 'bounded-ordinary-pair' ? [a[0], ids.get(local.get(a[1]).cell), a[2], ids.get(local.get(a[3]).cell), a[4]] :
        a?.[0] === 'bounded-ordinary-caller' ? [a[0], ids.get(local.get(a[1]).cell), ...a.slice(2)] :
        a?.[0] === 'closure-choice' ? ['closure-choice', ids.get(local.get(a[1]).cell), a[2], ...a.slice(3).map(n => ids.get(local.get(n).cell))] : a]
      if (tag === 'async-closure-write') return [tag, ids.get(local.get(a).cell), ids.get(local.get(b).cell), ...(d === undefined ? [] : [d])]
      if (tag === 'write-default-callable') return [tag, ids.get(local.get(a).cell), b]
      if (tag === 'owned-record-def') return [tag, ids.get(local.get(a).cell), b, ...(b === 'ordinary' ? [structuredClone(d)] : [])]
      if (tag === 'owned-derived-class-def' || tag === 'owned-derived-private-class-def') return [tag, ids.get(local.get(a).cell), ids.get(local.get(b).cell), structuredClone(d), structuredClone(e),
          ...(tag === 'owned-derived-private-class-def' ? [f] : [])]
      if (tag === 'owned-private-class-def') return [tag, ids.get(local.get(a).cell), structuredClone(b), structuredClone(d), e]
      if (tag === 'owned-class-def') return [tag, ids.get(local.get(a).cell), structuredClone(b), structuredClone(d)]
      if (tag === 'owned-class-construct') return [tag,ids.get(local.get(a).cell),ids.get(local.get(b).cell),
        Array.isArray(d)?lowerValue(d):d]
      if (tag === 'owned-generator-instance' || tag === 'owned-generator-request') return [
        tag, ids.get(local.get(a).cell), ids.get(local.get(b).cell), d, ...(tag === 'owned-generator-request' ? [structuredClone(e)] : []),
      ]
      if (tag === 'owned-async-instance' || tag === 'owned-async-request' || tag === 'owned-async-await') return [
        tag, ids.get(local.get(a).cell), ids.get(local.get(b).cell), ...(d===undefined?[]:[d]), ...(tag==='owned-async-request'?[e]:[]),
      ]
      if (tag === 'owned-async-pulse') return [tag,[...a]]
      if (tag === 'owned-async-iterator-def' || tag === 'owned-iterator-def' || tag === 'owned-generator-def' || tag === 'owned-async-generator-def') return [tag, ids.get(local.get(a).cell), structuredClone(b)]
      if (tag === 'owned-for-of' || tag === 'owned-for-await') {
        const cellId = name => ids.get(local.get(name).cell)
        const lowerLoopOperand = v => v[0] === 'owned-property' ? lowerValue(v) : [...v]
        const lowerBody = body => body.map(([kind, x, y, then, otherwise]) => {
          if (kind === 'observe' || kind === 'throw') return [kind, lowerLoopOperand(x)]
          if (kind === 'set') return [kind, cellId(x), y, lowerLoopOperand(then)]
          if (kind === 'if-equal') return [kind, lowerLoopOperand(x), lowerLoopOperand(y), lowerBody(then), lowerBody(otherwise)]
          return [kind]
        })
        return [tag, Array.isArray(a) ? [a[0],cellId(a[1]),a[2]] : cellId(a), lowerBody(b)]
      }
      if (tag === 'owned-array-bind') return [tag, ids.get(local.get(a).cell), b.map(([kind, name, expr]) => {
        if (kind === 'elision') return [kind]
        return [kind, ids.get(local.get(name).cell), ...(expr ? [expr[0] === 'prior-number-add' ?
          [expr[0], ids.get(local.get(expr[1]).cell), expr[2]] : [...expr]] : [])]
      })]
      if(tag==='owned-array-for-await-body'||tag==='owned-iterator-for-await-body'||tag==='owned-async-iterator-loop'){
        const ref=value=>Array.isArray(value)&&['owned-error-ref','owned-throw-record-ref','owned-throw-symbol-ref','catch-symbol-field'].includes(value[0])?[value[0],ids.get(local.get(value[1]).cell)]:value
        const awaitValue=v=>typeof v[0]==='boolean'?[v[0],ref(v[1])]:[v[0],v[1],awaitValue(v[2]),awaitValue(v[3])]
        const lowerBlock=body=>body.map(([kind,v,w,x,y])=>kind==='if-equal'||kind==='if-same'?[kind,ref(v),ref(w),lowerBlock(x),lowerBlock(y)]:
          kind==='await'?[kind,awaitValue(v)]:kind==='set'?[kind,ids.get(local.get(v).cell),w,x]:kind==='write-scalar'?[kind,ids.get(local.get(v).cell),w]:
          kind==='break'||kind==='continue'?[kind]:[kind,ref(v)])
        return tag==='owned-async-iterator-loop'?[tag,ids.get(local.get(a).cell),lowerBlock(b)]:[tag,ids.get(local.get(a).cell),lowerBlock(b),d,...(e?[lowerBlock(e)]:[]),...(f===undefined?[]:[f]),...(g===undefined?[]:[g===null?null:lowerBlock(g)]),...(h===undefined?[]:[lowerBlock(h)]),...(i===undefined?[]:[i])]
      }
      if(tag==='owned-loop-symbol-table')return [tag,ids.get(local.get(a).cell),b.map(([key,value])=>[ids.get(local.get(key).cell),value])]
      if(tag==='owned-loop-symbol-def'||tag==='owned-loop-record-def'||tag==='owned-loop-error-def')return [tag,ids.get(local.get(a).cell),structuredClone(b)]
      if(tag==='owned-loop-array-read')return [tag,ids.get(local.get(a).cell),ids.get(local.get(b).cell),d]
      if(cursorOps.includes(tag)){
        const dest=ids.get(local.get(a).cell)
        return tag==='owned-cursor-set'?[tag,dest,b,structuredClone(d)]:[tag,dest,ids.get(local.get(b).cell)]
      }
      if (tag === 'owned-array-def') return [tag, ids.get(local.get(a).cell), [ownedClassArrayCompositionGraphFormat, ownedLocalClassArrayCompositionGraphFormat, ownedIntrinsicClassArrayCompositionGraphFormat, ownedMultiResumeClassArrayGraphFormat, ownedResumableClassArrayGraphFormat, ownedImportedConstructorGraphFormat, ownedRecordArraySpreadGraphFormat, ownedRecordArrayDefaultsGraphFormat, ownedRecordArrayBindingGraphFormat, ownedArrayForOfGraphFormat, ownedIteratorGraphFormat, ownedGeneratorIteratorGraphFormat, ownedGeneratorDirectGraphFormat, ownedAsyncGeneratorGraphFormat, ownedAsyncCompletionGraphFormat, ownedQueuedAsyncGraphFormat, ownedQueuedAsyncTapesGraphFormat].includes(plan.format) ? lowerSpreadElements(b) : structuredClone(b)]
      if (tag === 'owned-integrity') return [tag, ids.get(local.get(a).cell), b]
      if (tag === 'owned-define-data') return [tag, ids.get(local.get(a).cell), lowerKey(b), structuredClone(d)]
      if (tag === 'owned-delete-data') return [tag, ids.get(local.get(a).cell), lowerKey(b)]
      if (tag === 'owned-symbol-def') return [tag, ids.get(local.get(a).cell), b]
      if (tag === 'owned-symbol-alias') return [tag, ids.get(local.get(a).cell), ids.get(local.get(b).cell)]
      if (tag === 'owned-set-effect') return [tag, lowerValue(a)]
      if (tag === 'owned-setter-install' || tag === 'owned-accessor-install') return [tag, ids.get(local.get(a).cell), b, structuredClone(d)]
      if (tag === 'owned-method-install') return [tag, ids.get(local.get(a).cell), lowerKey(b), ids.get(local.get(d).cell)]
      if (tag === 'owned-method-extract') return [tag, ids.get(local.get(a).cell), ids.get(local.get(b).cell), lowerKey(d)]
      if (tag === 'owned-record-prototype' || tag === 'owned-record-alias') return [tag, ids.get(local.get(a).cell), ids.get(local.get(b).cell)]
      if (tag === 'owned-record-iife') return [tag, ids.get(local.get(a).cell), b, structuredClone(d)]
      if (tag === 'observe') return [tag, lowerValue(a)]
      if (tag === 'pause') return [tag, a]
      if (tag === 'promise-bind-projection-await') return [tag, a, ids.get(local.get(b).cell), d, e]
      if (tag === 'promise-bind-chain-await') return [tag, a, ids.get(local.get(b).cell), d, e, f]
      if (tag === 'promise-computed-aggregate-bind') return [tag, ids.get(local.get(a).cell), structuredClone(b), d, e]
      if (tag === 'promise-computed-all-bind') return [tag, ids.get(local.get(a).cell), structuredClone(b), d]
      if (tag === 'promise-owned-thenable-await') return [tag, ids.get(local.get(a).cell), structuredClone(b)]
      if (tag === 'promise-bind-await') return [tag, a, ids.get(local.get(b).cell), d, e]
      if (tag === 'module-source-error') return [tag, a]
      if (tag === 'dynamic-import-catch-bound') return ['deferred-import-catch-bound',ids.get(local.get(a).cell),b]
      if (tag === 'promise-await') return [tag, a, b]
      if (tag === 'promise-then-await') return [tag, a, b, d]
      if (tag === 'pending-group-open') return [tag, a, b, d]
      if (tag === 'pending-group-await') return [tag, a]
      if (tag === 'promise-pending-bounded-await') return [tag, a, b]
      if (tag === 'promise-pending-race-await' || tag === 'promise-pending-any-await' || tag === 'promise-pending-all-await' || tag === 'promise-pending-all-settled-await') return [tag]
      if (tag === 'promise-all-await' || tag === 'promise-race-await' || tag === 'promise-all-settled-await' || tag === 'promise-any-await') return [tag, a]
      if (tag === 'promise-finally-await') return [tag, a, b, d]
      if (tag === 'promise-chain-await') return [tag, a, b, d]
      if (tag === 'promise-branch-await') return [tag, a, b, d, e]
      if (tag === 'dynamic-import-join') return ['deferred-import-join', a, b]
      if (tag === 'dynamic-import' || tag === 'dynamic-import-catch') return [tag === 'dynamic-import' ? 'deferred-import' : 'deferred-import-catch', a, b]
      return [tag, ids.get(local.get(a).cell), lowerValue(b)]
    }),
  })).sort((a, b) => a.url < b.url ? -1 : a.url === b.url ? 0 : 1)
}
