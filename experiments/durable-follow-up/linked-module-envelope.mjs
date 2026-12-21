import { createOwnedSymbolCompletionStore, ownedSymbolCompletionRef } from './owned-symbol-completion.mjs'
import { createOwnedRecordCompletionStore, ownedRecordCompletionRef } from './owned-record-completion.mjs'
import { decodeCompletionPrimitive, inspectCompletionPrimitive, isCompletionPrimitivePayload } from './owned-completion-value.mjs'
import { createOpaqueErrorIdentity, createOwnedErrorStore, ownedErrorReference } from './owned-error-value.mjs'
import { asyncFromSyncGraphFormat, asyncFromSyncEnvelopeFormat, asyncIteratorGraphFormat, asyncIteratorEnvelopeFormat, asyncIteratorOps, describeOwnedAsyncIterator, createOwnedAsyncIteratorLoop } from './owned-async-iterator.mjs'
import { resumableIteratorGraphFormat, resumableIteratorEnvelopeFormat, resumableIteratorOps, describeResumableIterator, openResumableIterator } from './owned-resumable-custom-iterator.mjs'
import { loopUnionCatchGraphFormat, loopUnionCatchEnvelopeFormat, loopSymbolCatchGraphFormat, loopSymbolCatchEnvelopeFormat, loopRecordCatchGraphFormat, loopRecordCatchEnvelopeFormat, loopGroundCatchGraphFormat, loopGroundCatchEnvelopeFormat, loopSpecialCatchGraphFormat, loopSpecialCatchEnvelopeFormat, loopExactCatchGraphFormat, loopExactCatchEnvelopeFormat, loopMixedCatchGraphFormat, loopMixedCatchEnvelopeFormat, loopOwnedErrorGraphFormat, loopOwnedErrorEnvelopeFormat, loopAwaitCatchFinallyGraphFormat, loopAwaitCatchFinallyEnvelopeFormat, loopCatchFinallyGraphFormat, loopCatchFinallyEnvelopeFormat, loopDoubleAwaitFinallyGraphFormat, loopDoubleAwaitFinallyEnvelopeFormat, loopNestedFinallyGraphFormat, loopNestedFinallyEnvelopeFormat, loopAwaitFinallyGraphFormat, loopAwaitFinallyEnvelopeFormat, loopFinallyGraphFormat, loopFinallyEnvelopeFormat, loopGraphFormat, loopEnvelopeFormat, loopOps, describeOwnedResumableForOf, advanceOwnedResumableForOf } from './owned-resumable-for-of.mjs'
import { cursorGraphFormat, cursorEnvelopeFormat, cursorOps, describeOwnedArrayContinuation } from './owned-resumable-array-cursor.mjs'
import { describeOwnedClassArrayComposition, describeOwnedLocalClassArrayComposition, describeOwnedIntrinsicClassArrayComposition } from './owned-class-array-composition.mjs'
import { validComputedAll, validComputedAggregateProgram } from './promise-reaction.mjs'
import { validOwnedThenable, ownedThenableKind } from './owned-thenable.mjs'
import { validIntrinsicImportJoin, describeDeferredIntrinsicDag, describeSharedDeferredIntrinsicDag, describeEagerDeferredIntrinsicDag } from './intrinsic-import-topology.mjs'
import { checkOwnedAsyncDirect, validOwnedAsyncGenerator, validOwnedAsyncHead, validOwnedEarlyAsyncBody, asyncPulseValues, createOwnedAsyncLoop, createOwnedQueuedAsyncGenerator } from './owned-async-generator.mjs'
import { validOwnedGeneratorPlan, ownedGeneratorInput, ownedGeneratorValue, ownedGeneratorRequestLimit, openOwnedGeneratorIterator } from './owned-generator-iterator.mjs'
import { throwCompletion } from './language-completion.mjs'
import { validOwnedIterator, openOwnedIterator } from './owned-iterator.mjs'
import { runOwnedForOf, runOwnedForOfBody } from './owned-for-of.mjs'
import { withUndefinedBindingDefault } from './undefined-default.mjs'
import { ownedSymbolBinding, createOwnedPropertyKeys } from './owned-property-key.mjs'
import { reduceOwnedMemberCall, reduceOwnedMemberUpdate, ownedExpressionValue, ownedMemberError } from './owned-member-call.mjs'
import { ownedRecordGraphFormat, ownedRecordAliasGraphFormat, ownedRecordNestedGraphFormat, ownedRecordCallableGraphFormat, ownedRecordOrdinaryGraphFormat, ownedRecordMethodGraphFormat, ownedRecordArgumentGraphFormat, ownedRecordPrototypeGraphFormat, ownedRecordAccessorGraphFormat, ownedRecordSetterGraphFormat, ownedRecordUpdateGraphFormat, ownedRecordClassGraphFormat, ownedClassArrayCompositionGraphFormat, ownedLocalClassArrayCompositionGraphFormat, ownedIntrinsicClassArrayCompositionGraphFormat, ownedMultiResumeClassArrayGraphFormat, ownedResumableClassArrayGraphFormat, ownedImportedConstructorGraphFormat, ownedRecordDerivedGraphFormat, ownedRecordSuperGraphFormat, ownedRecordPrivateGraphFormat, ownedRecordDerivedPrivateGraphFormat, ownedRecordKeyGraphFormat, ownedRecordOwnKeysGraphFormat, ownedRecordDescriptorGraphFormat, ownedRecordIntegrityGraphFormat, ownedRecordArrayGraphFormat, ownedRecordArraySpreadGraphFormat, ownedRecordArrayDefaultsGraphFormat, ownedRecordArrayBindingGraphFormat, ownedArrayForOfGraphFormat, ownedIteratorGraphFormat, ownedGeneratorIteratorGraphFormat, ownedGeneratorDirectGraphFormat, ownedAsyncGeneratorGraphFormat, ownedAsyncCompletionGraphFormat, ownedQueuedAsyncGraphFormat, ownedQueuedAsyncTapesGraphFormat, ownedArrayBound, validOwnedForOfBody, validOwnedArrayPattern, hasOwnedArrayDefaults, validOwnedDefaultActuals, validOwnedArrayElements, ownedDataFlags, validOwnedDescriptor, ownedPrivateName, validOwnedPrivateClass, validOwnedDerived, runOwnedSuperArgument,  validOwnedClass, ownedClassPrototypeKey, addOwnedNumbers,  validOwnedSetter, runOwnedSetter, runOwnedReceiverWriter,  validOwnedGetter, runOwnedGetter,  validOwnedArgumentTree, executeOwnedArgumentTree,  createOwnedMethodBindings, validOwnedOrdinary, validOwnedActuals, ownedArity, ownedRecordPath, ownedRecordName, ownedRecordKey, validOwnedProgram, validOwnedScalarLiteral, createOwnedRecordHeap } from './owned-record.mjs'
import { isBoundedRecursiveBody, boundedRecursiveArgument, runBoundedRecursiveCall, isBoundedOrdinaryLeaf, isBoundedOrdinaryCaller, boundedNumericCallable, runBoundedOrdinaryCall, ordinaryCallDepth, isBoundedOrdinaryPair, isBoundedOrdinaryChoice, isBoundedExpressionBody, isBoundedOrdinaryBody, ordinaryCallBudget, ordinaryCallees, usesOrdinaryLocalBinding, usesOrdinaryLocalWrite, usesOrdinaryShadow, usesOrdinaryTdzCatch, usesOrdinaryConstCatch, usesOrdinaryNumberCatch, usesOrdinaryFrameUnwind, usesOrdinaryFinally, usesOrdinaryNormalFinally, usesOrdinaryRethrow, ordinaryArity, ordinaryCallSites, usesOrdinaryTuple, ordinaryHasDefault, ordinaryHasFirstDefault, ordinaryNullable, ordinaryResultType, ordinarySiteMatches, usesParameterReferenceCatch, usesTypedOrdinaryConsumer, usesUnshadowedUndefined, ordinaryRest, usesOrdinaryRest, usesOrdinaryRestIndex, usesStrictArguments, usesOrdinaryRestSpread, ordinaryStrictTuple, usesOrdinaryFor, usesOrdinaryLoopControl, usesOrdinaryWhile, usesOrdinaryDoWhile, usesOrdinarySwitch, usesOrdinarySwitchTests, usesOrdinarySwitchScope, usesOrdinarySwitchShadow, usesOrdinarySwitchLabel, usesOrdinaryForLabel, usesOrdinaryLoopTargets, usesOrdinaryNestedLabels, usesOrdinaryIterationCaptures, usesOrdinaryDeclarationObservation, usesOrdinaryLocalFunctionHoist, usesOrdinaryLocalFunctionLive, usesOrdinaryLocalCaptureTdz, usesOrdinaryLocalCaptureRecovery } from './bounded-recursion.mjs'
import { isClosureDelta, closureNumber, stepClosureAddition, normalizeClosureDelta, initializeClosureLocal, closureStageBindings, closureHandlerStack, loopClosureHandlerStack, closureContinuationGraph, stepClosureContinuation } from './closure-transition.mjs'
import { jsonImportFormat, prepareJsonImportHost, linkedJsonNamespacePolicy, prepareNamespaceJsonHost } from './json-import.mjs'
import { createImportMetaRegistry } from './import-meta.mjs'
import { moduleScalarType, describeModuleScalar } from './module-scalar.mjs'
import { bindingProjectionType, bindingProjectionMode, pendingAggregateSpec, pendingGroupSites, reducePendingAggregate, projectComputedAggregateScalar } from './settled-aggregate.mjs'
import { isScalarReaction, isTwoStageScalarChain, isBoundedScalarChain, isAdoptingScalarChain, isScalarFinalizer, isTwoSettledScalarInputs, intrinsicSiblingTopology, describeIntrinsicDependencyGraph } from './promise-reaction.mjs'
import { createSccTransitionStepper } from './reference-scc.mjs'
import { createIntrinsicModuleEvaluation } from './intrinsic-module-evaluation.mjs'
import { computedAggregateGraphFormat, computedAllGraphFormat, ownedNestedThenableGraphFormat, ownedThenPropertyGraphFormat, ownedThenableGraphFormat, intrinsicCondensationGraphFormat, intrinsicDependencyDagGraphFormat, intrinsicSiblingsGraphFormat, intrinsicCompetingSiblingsGraphFormat, namespaceGraphFormatV2, namespaceAsyncGraphFormat, namespaceCallableGraphFormat, unicodeExportName, unicodeNamespaceExportsGraphFormat, quotedExportName, quotedNamespaceExportsGraphFormat, namespaceExportsGraphFormat, defaultCallableGraphFormat, importMetaGraphFormat, dynamicBlockedGraphFormat, dynamicBranchGraphFormat, dynamicIntrinsicBranchesGraphFormat, dynamicIntrinsicDagGraphFormat, dynamicSharedIntrinsicDagGraphFormat, dynamicIntrinsicCondensationGraphFormat, dynamicEagerDeferredIntrinsicGraphFormat, dynamicJoinGraphFormat, dynamicCatchGraphFormat, asyncOpenDependentSccGraphFormat, asyncOpenDagSccGraphFormat, asyncOpenSiblingSccGraphFormat, asyncOpenTwoSccGraphFormat, asyncOpenSccGraphFormat, namespaceGraphFormat, chordGraphFormat, parallelChordGraphFormat, twoChordGraphFormat, figureEightGraphFormat, structuralSccGraphFormat, intrinsicPromiseGraphFormat, intrinsicBindGraphFormat, intrinsicBindNullGraphFormat, intrinsicBindChainGraphFormat, intrinsicBindAdoptionGraphFormat, intrinsicBindProjectionGraphFormat, intrinsicBindStatusGraphFormat, intrinsicThenGraphFormat, intrinsicBranchGraphFormat, intrinsicChainGraphFormat, boundedChainGraphFormat, adoptingChainGraphFormat, adoptingOutcomeGraphFormat, intrinsicFinallyGraphFormat, intrinsicAllGraphFormat, intrinsicRaceGraphFormat, intrinsicAllSettledGraphFormat, intrinsicAnyGraphFormat, pendingRaceGraphFormat, pendingAnyGraphFormat, pendingAllGraphFormat, pendingAllSettledGraphFormat, pendingBoundedGraphFormat, pendingSequenceGraphFormat, pendingGroupsGraphFormat, pendingOverlapRejectionGraphFormat, describeLinkedModuleOverlap } from './static-esm-graph.mjs'

export const linkedPendingOverlapRejectionFormat = 'portable-linked-module-fixture-pending-groups-scc/2'
export const linkedPendingGroupsFormat = 'portable-linked-module-fixture-pending-groups-scc/1'
export const linkedPendingSequenceFormat = 'portable-linked-module-fixture-pending-sequence-scc/1'
export const linkedPendingBoundedFormat = 'portable-linked-module-fixture-pending-bounded-scc/1'
export const linkedPendingAllSettledFormat = 'portable-linked-module-fixture-pending-all-settled-scc/1'
export const linkedPendingAllFormat = 'portable-linked-module-fixture-pending-all-scc/1'
export const linkedPendingAnyFormat = 'portable-linked-module-fixture-pending-any-scc/1'
export const linkedPendingRaceFormat = 'portable-linked-module-fixture-pending-race-scc/1'
export const linkedIntrinsicAnyFormat = 'portable-linked-module-intrinsic-any-scc/1'
export const linkedIntrinsicAllSettledFormat = 'portable-linked-module-intrinsic-all-settled-scc/1'
export const linkedIntrinsicRaceFormat = 'portable-linked-module-intrinsic-race-scc/1'
export const linkedIntrinsicAllFormat = 'portable-linked-module-intrinsic-all-scc/1'
export const linkedIntrinsicFinallyFormat = 'portable-linked-module-intrinsic-finally-scc/1'
export const linkedAdoptingOutcomeFormat = 'portable-linked-module-intrinsic-adoption-scc/2'
export const linkedAdoptingChainFormat = 'portable-linked-module-intrinsic-adoption-scc/1'
export const linkedBoundedChainFormat = 'portable-linked-module-intrinsic-bounded-chain-scc/1'
export const linkedIntrinsicChainFormat = 'portable-linked-module-intrinsic-chain-scc/1'
export const linkedIntrinsicBranchFormat = 'portable-linked-module-intrinsic-branch-scc/1'
export const linkedOwnedQueuedAsyncTapesFormat = 'portable-linked-module-owned-record/32'
export const linkedOwnedQueuedAsyncFormat = 'portable-linked-module-owned-record/31'
export const linkedOwnedAsyncCompletionFormat = 'portable-linked-module-owned-record/30'
export const linkedOwnedAsyncGeneratorFormat = 'portable-linked-module-owned-record/29'
export const linkedOwnedGeneratorDirectFormat = 'portable-linked-module-owned-record/28'
export const linkedOwnedGeneratorIteratorFormat = 'portable-linked-module-owned-record/27'
export const linkedOwnedIteratorFormat = 'portable-linked-module-owned-record/26'
export const linkedOwnedArrayForOfFormat = 'portable-linked-module-owned-record/25'
export const linkedOwnedRecordArrayBindingFormat = 'portable-linked-module-owned-record/24'
export const linkedOwnedRecordArrayDefaultsFormat = 'portable-linked-module-owned-record/23'
export const linkedOwnedRecordArraySpreadFormat = 'portable-linked-module-owned-record/22'
export const linkedOwnedRecordArrayFormat = 'portable-linked-module-owned-record/21'
export const linkedOwnedRecordIntegrityFormat = 'portable-linked-module-owned-record/20'
export const linkedOwnedRecordDescriptorFormat = 'portable-linked-module-owned-record/19'
export const linkedOwnedRecordOwnKeysFormat = 'portable-linked-module-owned-record/18'
export const linkedOwnedRecordKeyFormat = 'portable-linked-module-owned-record/17'
export const linkedOwnedRecordDerivedPrivateFormat = 'portable-linked-module-owned-record/16'
export const linkedOwnedRecordPrivateFormat = 'portable-linked-module-owned-record/15'
export const linkedOwnedRecordSuperFormat = 'portable-linked-module-owned-record/14'
export const linkedOwnedRecordDerivedFormat = 'portable-linked-module-owned-record/13'
export const linkedOwnedMultiResumeClassArrayFormat = 'portable-linked-module-owned-class-array-composition/6'
export const linkedOwnedResumableClassArrayFormat = 'portable-linked-module-owned-class-array-composition/5'
export const linkedOwnedImportedConstructorFormat = 'portable-linked-module-owned-class-array-composition/4'
export const linkedOwnedIntrinsicClassArrayCompositionFormat = 'portable-linked-module-owned-class-array-composition/3'
export const linkedOwnedLocalClassArrayCompositionFormat = 'portable-linked-module-owned-class-array-composition/2'
export const linkedOwnedClassArrayCompositionFormat = 'portable-linked-module-owned-class-array-composition/1'
export const linkedOwnedRecordClassFormat = 'portable-linked-module-owned-record/12'
export const linkedOwnedRecordUpdateFormat = 'portable-linked-module-owned-record/11'
export const linkedOwnedRecordSetterFormat = 'portable-linked-module-owned-record/10'
export const linkedOwnedRecordAccessorFormat = 'portable-linked-module-owned-record/9'
export const linkedOwnedRecordPrototypeFormat = 'portable-linked-module-owned-record/8'
export const linkedOwnedRecordArgumentFormat = 'portable-linked-module-owned-record/7'
export const linkedOwnedRecordMethodFormat = 'portable-linked-module-owned-record/6'
export const linkedOwnedRecordOrdinaryFormat = 'portable-linked-module-owned-record/5'
export const linkedOwnedRecordCallableFormat = 'portable-linked-module-owned-record/4'
export const linkedOwnedRecordNestedFormat = 'portable-linked-module-owned-record/3'
export const linkedOwnedRecordAliasFormat = 'portable-linked-module-owned-record/2'
export const linkedOwnedRecordFormat = 'portable-linked-module-owned-record/1'
export const linkedIntrinsicCondensationFormat = 'portable-linked-module-intrinsic-condensation/1'
export const linkedIntrinsicDependencyDagFormat = 'portable-linked-module-intrinsic-dependency-dag/1'
export const linkedIntrinsicCompetingSiblingsFormat = 'portable-linked-module-intrinsic-sibling-dag/2'
export const linkedIntrinsicSiblingsFormat = 'portable-linked-module-intrinsic-sibling-dag/1'
export const linkedIntrinsicThenFormat = 'portable-linked-module-intrinsic-then-scc/1'
export const linkedIntrinsicBindStatusFormat = 'portable-linked-module-intrinsic-bind-projection-scc/2'
export const linkedIntrinsicBindProjectionFormat = 'portable-linked-module-intrinsic-bind-projection-scc/1'
export const linkedIntrinsicBindAdoptionFormat = 'portable-linked-module-intrinsic-bind-adoption-scc/1'
export const linkedIntrinsicBindChainFormat = 'portable-linked-module-intrinsic-bind-chain-scc/1'
export const linkedIntrinsicBindNullFormat = 'portable-linked-module-intrinsic-bind-scc/2'
export const linkedIntrinsicBindFormat = 'portable-linked-module-intrinsic-bind-scc/1'
export const linkedIntrinsicPromiseFormat = 'portable-linked-module-intrinsic-promise-scc/1'
export const linkedStructuralTwoAwaitUnifiedFormat = 'portable-linked-module-closed-scc-two-await-plan/1'
export const linkedStructuralSequentialAwaitFormat = 'portable-linked-module-closed-scc-sequential-await/1'
export const linkedStructuralTwoAwaitFormat = 'portable-linked-module-closed-scc-two-await/1'
export const linkedStructuralSccFormat = 'portable-linked-module-closed-scc/1'
export const linkedFigureEightFormat = 'portable-linked-module-figure-eight/1'
export const linkedTwoChordFormat = 'portable-linked-module-two-chord/1'
export const linkedChordParallelFormat = 'portable-linked-module-chord-parallel-await/1'
export const linkedChordTwoAwaitFormat = 'portable-linked-module-chord-two-await/1'
export const linkedChordFormat = 'portable-linked-module-chord/1'
export const linkedAsyncOpenDependentFormat = 'portable-linked-module-open-scc-dependent-dag/1'
export const linkedAsyncOpenDagFormat = 'portable-linked-module-open-scc-async-dag/1'
export const linkedAsyncOpenSiblingFormat = 'portable-linked-module-two-await-open-sibling/1'
export const linkedAsyncOpenTwoFormat = 'portable-linked-module-two-await-open-scc/1'
export const linkedAsyncOpenFormat = 'portable-linked-module-one-await-open-scc/1'
export const linkedNamespaceGraphFormat = 'portable-linked-module-namespace-graph/2'
export const linkedNamespaceJsonCapability = linkedNamespaceGraphFormat + '+closed-json'
export const linkedNamespaceCallableCapability = linkedNamespaceGraphFormat + '+literal-callable'
export const linkedUnicodeNamespaceExportsFormat = 'portable-linked-module-quoted-namespace-exports/2'
export const linkedQuotedNamespaceExportsFormat = 'portable-linked-module-quoted-namespace-exports/1'
export const linkedNamespaceExportsFormat = 'portable-linked-module-namespace-exports/1'
export const linkedNamespaceAsyncFormat = 'portable-linked-module-namespace-async-dependency/1'
export const linkedNamespaceCallableFormat = 'portable-linked-module-namespace-live-callable/1'
export const linkedDefaultCallableFormat = 'portable-linked-module-default-callable/1'
export const linkedJsonHostFormat = 'portable-linked-module-json-attributes/1'
export const linkedJsonPolicy = 'closed-json-fixture-bundle/1'
export const linkedImportMetaFormat = 'portable-linked-module-logical-import-meta/1'
export const linkedDynamicBlockedFormat = 'portable-linked-module-dynamic-wait-cycle/1'
export const linkedComputedAggregateFormat = 'portable-linked-module-computed-aggregate-dag/1'
export const linkedComputedAllFormat = 'portable-linked-module-computed-all-dag/1'
export const linkedOwnedNestedThenableFormat = 'portable-linked-module-owned-thenable-dag/3'
export const linkedOwnedThenPropertyFormat = 'portable-linked-module-owned-thenable-dag/2'
export const linkedOwnedThenableFormat = 'portable-linked-module-owned-thenable-dag/1'
export const linkedDynamicEagerDeferredIntrinsicFormat = 'portable-linked-module-eager-deferred-intrinsic-dag/1'
export const linkedDynamicIntrinsicCondensationFormat = 'portable-linked-module-deferred-intrinsic-condensation/1'
export const linkedDynamicSharedIntrinsicDagFormat = 'portable-linked-module-shared-deferred-intrinsic-dag/1'
export const linkedDynamicIntrinsicDagFormat = 'portable-linked-module-deferred-intrinsic-dag/1'
export const linkedDynamicIntrinsicBranchesFormat = 'portable-linked-module-intrinsic-two-importers/1'
export const linkedDynamicBranchFormat = 'portable-linked-module-two-importers/1'
export const linkedDynamicJoinFormat = 'portable-linked-module-joined-import/1'
export const linkedDynamicCatchFormat = 'portable-linked-module-caught-import/1'
export const linkedSyncOpenFormat = 'portable-linked-module-sync-open-scc/1'
export const linkedEnvelopeFormat = 'portable-linked-module/1'
export const linkedEnvelopeRingCapability = linkedEnvelopeFormat + '+ring-scc'
export const linkedEnvelopeBoundedRingCapability = linkedEnvelopeFormat + '+bounded-ring-scc'

export const linkedEvaluationRecordFormat = 'portable-linked-evaluation-record/1'
export const linkedEnvelopePairedCapability = linkedEnvelopeFormat + '+paired-scc'
export const linkedEnvelopeDynamicAwaitCapability = linkedEnvelopeFormat + '+bundle-import-await'
export const linkedEnvelopeDynamicCapability = linkedEnvelopeFormat + '+bundle-import'
export const linkedEnvelopeQueuedCapability = linkedEnvelopeFormat + '+queued-await'
const name = (x) => typeof x === 'string' && /^[a-z][a-z0-9]{0,23}$/.test(x)
const moduleId = (x) => typeof x === 'string' && /^\.\/[a-z][a-z0-9]{0,23}\.m?js$/.test(x)
const tuple = (x, n) => Array.isArray(x) && x.length === n
const bounded = (x, n = 128) => Array.isArray(x) && x.length <= n
const shape = (x, fields) => x && typeof x === 'object' && !Array.isArray(x) &&
  Object.keys(x).sort().join() === fields
const assert = (ok, why) => { if (!ok) throw Error(why) }
const ordered = (list, key) => list.every((item, i) => i === 0 || key(list[i - 1]) < key(item))

export function lowerLinkedModuleEnvelope(plan, { syncOpen = false } = {}) {
  if (plan?.format === jsonImportFormat) {
    prepareJsonImportHost(plan)
    const envelope = {
      format: linkedJsonHostFormat, entry: plan.entry,
      host: { policy: linkedJsonPolicy, modules: structuredClone(plan.modules), imports: structuredClone(plan.imports) },
      modules: [{
        url: plan.entry, requests: [], cells: [], aliases: [], namespaces: [], exports: [],
        steps: plan.observations.map((op) => ['observe', ['json-host-scalar', structuredClone(op)]]),
      }],
    }
    admit(envelope)
    return envelope
  }
  const modules = describeLinkedModuleOverlap(plan, { syncOpen })
  const awaits = modules.reduce((n, m) => n + m.steps.filter(([tag]) => tag === 'pause').length, 0)
  const format = plan.format === asyncFromSyncGraphFormat ? asyncFromSyncEnvelopeFormat : plan.format === asyncIteratorGraphFormat ? asyncIteratorEnvelopeFormat : plan.format === resumableIteratorGraphFormat ? resumableIteratorEnvelopeFormat : plan.format === loopUnionCatchGraphFormat ? loopUnionCatchEnvelopeFormat : plan.format === loopSymbolCatchGraphFormat ? loopSymbolCatchEnvelopeFormat : plan.format === loopRecordCatchGraphFormat ? loopRecordCatchEnvelopeFormat : plan.format === loopGroundCatchGraphFormat ? loopGroundCatchEnvelopeFormat : plan.format === loopSpecialCatchGraphFormat ? loopSpecialCatchEnvelopeFormat : plan.format === loopExactCatchGraphFormat ? loopExactCatchEnvelopeFormat : plan.format === loopMixedCatchGraphFormat ? loopMixedCatchEnvelopeFormat : plan.format === loopOwnedErrorGraphFormat ? loopOwnedErrorEnvelopeFormat : plan.format === loopAwaitCatchFinallyGraphFormat ? loopAwaitCatchFinallyEnvelopeFormat : plan.format === loopCatchFinallyGraphFormat ? loopCatchFinallyEnvelopeFormat : plan.format === loopDoubleAwaitFinallyGraphFormat ? loopDoubleAwaitFinallyEnvelopeFormat : plan.format === loopNestedFinallyGraphFormat ? loopNestedFinallyEnvelopeFormat : plan.format === loopAwaitFinallyGraphFormat ? loopAwaitFinallyEnvelopeFormat : plan.format === loopFinallyGraphFormat ? loopFinallyEnvelopeFormat : plan.format === loopGraphFormat ? loopEnvelopeFormat : plan.format === cursorGraphFormat ? cursorEnvelopeFormat : plan.format === ownedQueuedAsyncTapesGraphFormat ? linkedOwnedQueuedAsyncTapesFormat : plan.format === ownedQueuedAsyncGraphFormat ? linkedOwnedQueuedAsyncFormat : plan.format === ownedAsyncCompletionGraphFormat ? linkedOwnedAsyncCompletionFormat : plan.format === ownedAsyncGeneratorGraphFormat ? linkedOwnedAsyncGeneratorFormat : plan.format === ownedGeneratorDirectGraphFormat ? linkedOwnedGeneratorDirectFormat : plan.format === ownedGeneratorIteratorGraphFormat ? linkedOwnedGeneratorIteratorFormat : plan.format === ownedIteratorGraphFormat ? linkedOwnedIteratorFormat : plan.format === ownedArrayForOfGraphFormat ? linkedOwnedArrayForOfFormat : plan.format === ownedRecordArrayBindingGraphFormat ? linkedOwnedRecordArrayBindingFormat : plan.format === ownedRecordArrayDefaultsGraphFormat ? linkedOwnedRecordArrayDefaultsFormat : plan.format === ownedRecordArraySpreadGraphFormat ? linkedOwnedRecordArraySpreadFormat : plan.format === ownedRecordArrayGraphFormat ? linkedOwnedRecordArrayFormat : plan.format === ownedRecordIntegrityGraphFormat ? linkedOwnedRecordIntegrityFormat : plan.format === ownedRecordDescriptorGraphFormat ? linkedOwnedRecordDescriptorFormat : plan.format === ownedRecordOwnKeysGraphFormat ? linkedOwnedRecordOwnKeysFormat : plan.format === ownedRecordKeyGraphFormat ? linkedOwnedRecordKeyFormat : plan.format === ownedRecordDerivedPrivateGraphFormat ? linkedOwnedRecordDerivedPrivateFormat : plan.format === ownedRecordPrivateGraphFormat ? linkedOwnedRecordPrivateFormat : plan.format === ownedRecordSuperGraphFormat ? linkedOwnedRecordSuperFormat : plan.format === ownedRecordDerivedGraphFormat ? linkedOwnedRecordDerivedFormat : plan.format === ownedMultiResumeClassArrayGraphFormat ? linkedOwnedMultiResumeClassArrayFormat : plan.format === ownedResumableClassArrayGraphFormat ? linkedOwnedResumableClassArrayFormat : plan.format === ownedImportedConstructorGraphFormat ? linkedOwnedImportedConstructorFormat : plan.format === ownedIntrinsicClassArrayCompositionGraphFormat ? linkedOwnedIntrinsicClassArrayCompositionFormat : plan.format === ownedLocalClassArrayCompositionGraphFormat ? linkedOwnedLocalClassArrayCompositionFormat : plan.format === ownedClassArrayCompositionGraphFormat ? linkedOwnedClassArrayCompositionFormat : plan.format === ownedRecordClassGraphFormat ? linkedOwnedRecordClassFormat : plan.format === ownedRecordUpdateGraphFormat ? linkedOwnedRecordUpdateFormat : plan.format === ownedRecordSetterGraphFormat ? linkedOwnedRecordSetterFormat : plan.format === ownedRecordAccessorGraphFormat ? linkedOwnedRecordAccessorFormat : plan.format === ownedRecordPrototypeGraphFormat ? linkedOwnedRecordPrototypeFormat : plan.format === ownedRecordArgumentGraphFormat ? linkedOwnedRecordArgumentFormat : plan.format === ownedRecordMethodGraphFormat ? linkedOwnedRecordMethodFormat : plan.format === ownedRecordOrdinaryGraphFormat ? linkedOwnedRecordOrdinaryFormat : plan.format === ownedRecordCallableGraphFormat ? linkedOwnedRecordCallableFormat : plan.format === ownedRecordNestedGraphFormat ? linkedOwnedRecordNestedFormat : plan.format === ownedRecordAliasGraphFormat ? linkedOwnedRecordAliasFormat : plan.format === ownedRecordGraphFormat ? linkedOwnedRecordFormat : plan.format === computedAggregateGraphFormat ? linkedComputedAggregateFormat : plan.format === computedAllGraphFormat ? linkedComputedAllFormat : plan.format === ownedNestedThenableGraphFormat ? linkedOwnedNestedThenableFormat : plan.format === ownedThenPropertyGraphFormat ? linkedOwnedThenPropertyFormat : plan.format === ownedThenableGraphFormat ? linkedOwnedThenableFormat : plan.format === intrinsicCondensationGraphFormat ? linkedIntrinsicCondensationFormat : plan.format === intrinsicDependencyDagGraphFormat ? linkedIntrinsicDependencyDagFormat : plan.format === intrinsicCompetingSiblingsGraphFormat ? linkedIntrinsicCompetingSiblingsFormat : plan.format === intrinsicSiblingsGraphFormat ? linkedIntrinsicSiblingsFormat : plan.format === namespaceGraphFormatV2 ? linkedNamespaceGraphFormat : plan.format === namespaceAsyncGraphFormat ? linkedNamespaceAsyncFormat : plan.format === namespaceCallableGraphFormat ? linkedNamespaceCallableFormat : plan.format === unicodeNamespaceExportsGraphFormat ? linkedUnicodeNamespaceExportsFormat : plan.format === quotedNamespaceExportsGraphFormat ? linkedQuotedNamespaceExportsFormat : plan.format === namespaceExportsGraphFormat ? linkedNamespaceExportsFormat : plan.format === defaultCallableGraphFormat ? linkedDefaultCallableFormat : plan.format === dynamicBlockedGraphFormat ? linkedDynamicBlockedFormat : plan.format === importMetaGraphFormat ? linkedImportMetaFormat : plan.format === dynamicEagerDeferredIntrinsicGraphFormat ? linkedDynamicEagerDeferredIntrinsicFormat : plan.format === dynamicIntrinsicCondensationGraphFormat ? linkedDynamicIntrinsicCondensationFormat : plan.format === dynamicSharedIntrinsicDagGraphFormat ? linkedDynamicSharedIntrinsicDagFormat : plan.format === dynamicIntrinsicDagGraphFormat ? linkedDynamicIntrinsicDagFormat : plan.format === dynamicIntrinsicBranchesGraphFormat ? linkedDynamicIntrinsicBranchesFormat : plan.format === dynamicBranchGraphFormat ? linkedDynamicBranchFormat : plan.format === dynamicJoinGraphFormat ? linkedDynamicJoinFormat : plan.format === dynamicCatchGraphFormat ? linkedDynamicCatchFormat : plan.format === asyncOpenDependentSccGraphFormat ? linkedAsyncOpenDependentFormat : plan.format === asyncOpenDagSccGraphFormat ? linkedAsyncOpenDagFormat : plan.format === asyncOpenSiblingSccGraphFormat ? linkedAsyncOpenSiblingFormat : plan.format === asyncOpenTwoSccGraphFormat ? linkedAsyncOpenTwoFormat : plan.format === asyncOpenSccGraphFormat ? linkedAsyncOpenFormat : plan.format === namespaceGraphFormat ? linkedSyncOpenFormat : plan.format === intrinsicBindStatusGraphFormat ? linkedIntrinsicBindStatusFormat : plan.format === intrinsicBindProjectionGraphFormat ? linkedIntrinsicBindProjectionFormat : plan.format === intrinsicBindAdoptionGraphFormat ? linkedIntrinsicBindAdoptionFormat : plan.format === intrinsicBindChainGraphFormat ? linkedIntrinsicBindChainFormat : plan.format === intrinsicBindNullGraphFormat ? linkedIntrinsicBindNullFormat : plan.format === intrinsicBindGraphFormat ? linkedIntrinsicBindFormat : plan.format === pendingOverlapRejectionGraphFormat ? linkedPendingOverlapRejectionFormat : plan.format === pendingGroupsGraphFormat ? linkedPendingGroupsFormat : plan.format === pendingSequenceGraphFormat ? linkedPendingSequenceFormat : plan.format === pendingBoundedGraphFormat ? linkedPendingBoundedFormat : plan.format === pendingAllSettledGraphFormat ? linkedPendingAllSettledFormat : plan.format === pendingAllGraphFormat ? linkedPendingAllFormat : plan.format === pendingAnyGraphFormat ? linkedPendingAnyFormat : plan.format === pendingRaceGraphFormat ? linkedPendingRaceFormat : plan.format === intrinsicAnyGraphFormat ? linkedIntrinsicAnyFormat : plan.format === intrinsicAllSettledGraphFormat ? linkedIntrinsicAllSettledFormat : plan.format === intrinsicRaceGraphFormat ? linkedIntrinsicRaceFormat : plan.format === intrinsicAllGraphFormat ? linkedIntrinsicAllFormat : plan.format === intrinsicFinallyGraphFormat ? linkedIntrinsicFinallyFormat : plan.format === adoptingOutcomeGraphFormat ? linkedAdoptingOutcomeFormat : plan.format === adoptingChainGraphFormat ? linkedAdoptingChainFormat : plan.format === boundedChainGraphFormat ? linkedBoundedChainFormat : plan.format === intrinsicChainGraphFormat ? linkedIntrinsicChainFormat : plan.format === intrinsicBranchGraphFormat ? linkedIntrinsicBranchFormat : plan.format === intrinsicThenGraphFormat ? linkedIntrinsicThenFormat : plan.format === intrinsicPromiseGraphFormat ? linkedIntrinsicPromiseFormat : plan.format === structuralSccGraphFormat
    ? (awaits === 2 ? linkedStructuralTwoAwaitUnifiedFormat : linkedStructuralSccFormat) : plan.format === figureEightGraphFormat ? linkedFigureEightFormat : plan.format === twoChordGraphFormat ? linkedTwoChordFormat : plan.format === parallelChordGraphFormat ? linkedChordParallelFormat : plan.format !== chordGraphFormat ? linkedEnvelopeFormat :
    awaits === 2
      ? linkedChordTwoAwaitFormat : linkedChordFormat
  const envelope = { format, entry: plan.entry, modules, ...(plan.host ? { host: structuredClone(plan.host) } : {}) }
  admit(envelope)
  return envelope
}

function admit(envelope) {
  const cursorResume=envelope?.format===cursorEnvelopeFormat
  const asyncFromSync=envelope?.format===asyncFromSyncEnvelopeFormat
  const asyncIterator=asyncFromSync||envelope?.format===asyncIteratorEnvelopeFormat
  const resumableIterator=envelope?.format===resumableIteratorEnvelopeFormat
  const loopExact=envelope?.format===loopUnionCatchEnvelopeFormat?'union':envelope?.format===loopSymbolCatchEnvelopeFormat?'symbol':envelope?.format===loopRecordCatchEnvelopeFormat?'record':envelope?.format===loopGroundCatchEnvelopeFormat?'ground':envelope?.format===loopSpecialCatchEnvelopeFormat?'special':envelope?.format===loopExactCatchEnvelopeFormat
  const loopMixed=loopExact||envelope?.format===loopMixedCatchEnvelopeFormat
  const loopOwnedError=loopMixed||envelope?.format===loopOwnedErrorEnvelopeFormat
  const loopAwaitCatch=loopOwnedError||envelope?.format===loopAwaitCatchFinallyEnvelopeFormat
  const loopCatch=loopAwaitCatch||envelope?.format===loopCatchFinallyEnvelopeFormat
  const loopAwaitInner=envelope?.format===loopDoubleAwaitFinallyEnvelopeFormat
  const loopNestedCleanup=loopAwaitInner||envelope?.format===loopNestedFinallyEnvelopeFormat
  const loopAwaitCleanup=loopCatch||loopNestedCleanup||envelope?.format===loopAwaitFinallyEnvelopeFormat
  const loopCleanup=loopAwaitCleanup||envelope?.format===loopFinallyEnvelopeFormat
  const loopResume=loopCleanup||envelope?.format===loopEnvelopeFormat
  const localComposition=envelope?.format===linkedOwnedLocalClassArrayCompositionFormat
  const importedConstructor=envelope?.format===linkedOwnedImportedConstructorFormat
  const ownedResume=envelope?.format===linkedOwnedMultiResumeClassArrayFormat?2:envelope?.format===linkedOwnedResumableClassArrayFormat?1:0
  const intrinsicComposition=importedConstructor||envelope?.format===linkedOwnedIntrinsicClassArrayCompositionFormat
  const compositionEnabled=ownedResume||intrinsicComposition||localComposition||envelope?.format===linkedOwnedClassArrayCompositionFormat
  const ownedComposition=asyncIterator?describeOwnedAsyncIterator(envelope.entry,envelope.modules,true,asyncFromSync):resumableIterator?describeResumableIterator(envelope.entry,envelope.modules,true):loopResume?describeOwnedResumableForOf(envelope.entry,envelope.modules,true,loopCleanup,loopAwaitCleanup,loopNestedCleanup,loopAwaitInner,loopCatch,loopAwaitCatch,loopOwnedError,loopMixed,loopExact):cursorResume?describeOwnedArrayContinuation(envelope.entry,envelope.modules,true):compositionEnabled?(intrinsicComposition?describeOwnedIntrinsicClassArrayComposition:
    localComposition||ownedResume?describeOwnedLocalClassArrayComposition:describeOwnedClassArrayComposition)
    (envelope.entry,envelope.modules,true,ownedResume?null:importedConstructor,false,ownedResume):undefined
  if(asyncIterator)assert(ownedComposition,'Invalid linked bounded owned async iterator')
  if(resumableIterator)assert(ownedComposition,'Invalid linked bounded resumable owned iterator')
  if(loopResume)assert(ownedComposition,'Invalid linked bounded owned async for-of')
  if(cursorResume)assert(ownedComposition,'Invalid linked owned array continuation')
  if(compositionEnabled)assert(ownedComposition,'Invalid linked bounded owned class/array composition')

  const ownedDerivedPrivate = envelope?.format === linkedOwnedRecordDerivedPrivateFormat
  const ownedSuperMethods = ownedDerivedPrivate || envelope?.format === linkedOwnedRecordSuperFormat
  const ownedDerived = ownedSuperMethods || envelope?.format === linkedOwnedRecordDerivedFormat
  const ownedPrivate = ownedDerivedPrivate || envelope?.format === linkedOwnedRecordPrivateFormat
  const ownedClasses = compositionEnabled || ownedPrivate || ownedDerived || envelope?.format === linkedOwnedRecordClassFormat
  const ownedUpdates = envelope?.format === linkedOwnedRecordUpdateFormat
  const ownedIntegrity = envelope?.format === linkedOwnedRecordIntegrityFormat
  const ownedQueuedAsyncTapes = envelope?.format === linkedOwnedQueuedAsyncTapesFormat
  const ownedQueuedAsync = ownedQueuedAsyncTapes || envelope?.format === linkedOwnedQueuedAsyncFormat
  const ownedAsyncCompletion = ownedQueuedAsync || envelope?.format === linkedOwnedAsyncCompletionFormat
  const ownedAsyncGenerator = ownedAsyncCompletion || envelope?.format === linkedOwnedAsyncGeneratorFormat
  const ownedGeneratorDirect = ownedAsyncGenerator || envelope?.format === linkedOwnedGeneratorDirectFormat
  const ownedGenerator = ownedGeneratorDirect || envelope?.format === linkedOwnedGeneratorIteratorFormat
  const ownedCustomIterator = ownedGenerator || envelope?.format === linkedOwnedIteratorFormat
  const ownedIteration = ownedCustomIterator || envelope?.format === linkedOwnedArrayForOfFormat
  const ownedBinding = ownedIteration || envelope?.format === linkedOwnedRecordArrayBindingFormat
  const ownedDefaults = compositionEnabled || ownedBinding || envelope?.format === linkedOwnedRecordArrayDefaultsFormat
  const ownedSpread = ownedDefaults || envelope?.format === linkedOwnedRecordArraySpreadFormat
  const ownedArrays = loopResume || cursorResume || ownedSpread || envelope?.format === linkedOwnedRecordArrayFormat
  const ownedDescriptors = ownedArrays || ownedIntegrity || envelope?.format === linkedOwnedRecordDescriptorFormat
  const ownedOwnKeys = ownedDescriptors || envelope?.format === linkedOwnedRecordOwnKeysFormat
  const ownedKeys = ownedOwnKeys || envelope?.format === linkedOwnedRecordKeyFormat
  const ownedSetters = ownedKeys || ownedClasses || ownedUpdates || envelope?.format === linkedOwnedRecordSetterFormat
  const ownedAccessors = ownedSetters || envelope?.format === linkedOwnedRecordAccessorFormat
  const ownedPrototypes = ownedAccessors || envelope?.format === linkedOwnedRecordPrototypeFormat
  const ownedArguments = ownedPrototypes || envelope?.format === linkedOwnedRecordArgumentFormat
  const ownedMethods = ownedArguments || envelope?.format === linkedOwnedRecordMethodFormat
  const ownedOrdinary = ownedMethods || envelope?.format === linkedOwnedRecordOrdinaryFormat
  const ownedCallables = ownedOrdinary || envelope?.format === linkedOwnedRecordCallableFormat
  const ownedNested = ownedCallables || envelope?.format === linkedOwnedRecordNestedFormat
  const ownedAliases = ownedNested || envelope?.format === linkedOwnedRecordAliasFormat
  const ownedRecords = asyncIterator || resumableIterator || loopResume || cursorResume || ownedAliases || envelope?.format === linkedOwnedRecordFormat
  const bindingNameBase = ownedRecords ? n => ownedRecordName(n) && (!ownedAsyncGenerator || n !== 'Promise') && (!ownedKeys || n !== 'Symbol') && (!ownedOwnKeys || n !== 'Reflect') && (!ownedDescriptors || n !== 'Object') : name
  const bindingName = n => bindingNameBase(n) && (!intrinsicDynamic || !['Promise','Error'].includes(n)) && (!(ownedThenable||computedAll||computedAggregate) || n!=='Promise')
  const namespaceGraph = envelope?.format === linkedNamespaceGraphFormat
  const usesNamespaceJson = namespaceGraph && Object.hasOwn(envelope, 'host')
  const unicode = namespaceGraph || envelope?.format === linkedUnicodeNamespaceExportsFormat
  const namespaceAsync = namespaceGraph || envelope?.format === linkedNamespaceAsyncFormat
  const namespaceCallable = envelope?.format === linkedNamespaceCallableFormat
  const quoted = namespaceAsync || namespaceCallable || unicode || envelope?.format === linkedQuotedNamespaceExportsFormat
  const namespaceExports = quoted || envelope?.format === linkedNamespaceExportsFormat
  const defaultCallable = namespaceGraph || namespaceCallable || envelope?.format === linkedDefaultCallableFormat
  const jsonHostProfile = envelope?.format === linkedJsonHostFormat
  const logicalMeta = envelope?.format === linkedImportMetaFormat
  const dynamicBlocked = envelope?.format === linkedDynamicBlockedFormat
  const sharedIntrinsicDag = envelope?.format === linkedDynamicSharedIntrinsicDagFormat
  const deferredCondensation = envelope?.format === linkedDynamicIntrinsicCondensationFormat
  const eagerDeferredIntrinsic = envelope?.format === linkedDynamicEagerDeferredIntrinsicFormat
  const intrinsicDynamicDag = eagerDeferredIntrinsic || deferredCondensation || sharedIntrinsicDag || envelope?.format === linkedDynamicIntrinsicDagFormat
  const intrinsicDynamic = intrinsicDynamicDag || envelope?.format === linkedDynamicIntrinsicBranchesFormat
  const branchImports = intrinsicDynamic || envelope?.format === linkedDynamicBranchFormat
  const joinedImport = envelope?.format === linkedDynamicJoinFormat
  const caughtImport = envelope?.format === linkedDynamicCatchFormat
  const asyncOpenDependent = envelope?.format === linkedAsyncOpenDependentFormat
  const asyncOpenDag = envelope?.format === linkedAsyncOpenDagFormat
  const asyncOpenSibling = envelope?.format === linkedAsyncOpenSiblingFormat
  const asyncOpenTwo = envelope?.format === linkedAsyncOpenTwoFormat
  const openParallel = asyncOpenDependent || asyncOpenDag || asyncOpenSibling
  const asyncOpen = openParallel || asyncOpenTwo || envelope?.format === linkedAsyncOpenFormat
  const syncOpen = envelope?.format === linkedSyncOpenFormat
  const parallel = envelope?.format === linkedChordParallelFormat
  const two = parallel || envelope?.format === linkedChordTwoAwaitFormat
  const twoChords = envelope?.format === linkedTwoChordFormat
  const figureEight = envelope?.format === linkedFigureEightFormat
  const structuralTwo = envelope?.format === linkedStructuralTwoAwaitFormat
  const sequential = envelope?.format === linkedStructuralSequentialAwaitFormat
  const unifiedTwo = envelope?.format === linkedStructuralTwoAwaitUnifiedFormat
  const intrinsicPromise = envelope?.format === linkedIntrinsicPromiseFormat
  const intrinsicThen = envelope?.format === linkedIntrinsicThenFormat
  const intrinsicBranch = envelope?.format === linkedIntrinsicBranchFormat
  const competingSiblings = envelope?.format === linkedIntrinsicCompetingSiblingsFormat
  const intrinsicCondensation = envelope?.format === linkedIntrinsicCondensationFormat
  const ownedThenProperty = envelope?.format===linkedOwnedThenPropertyFormat
  const ownedNestedThenable = envelope?.format===linkedOwnedNestedThenableFormat
  const ownedThenable = ownedNestedThenable||ownedThenProperty||envelope?.format===linkedOwnedThenableFormat
  const computedAggregate = envelope?.format===linkedComputedAggregateFormat
  const computedAll = envelope?.format===linkedComputedAllFormat
  const intrinsicDependencyDag = computedAggregate || computedAll || ownedThenable || intrinsicCondensation || envelope?.format === linkedIntrinsicDependencyDagFormat
  const intrinsicSiblings = intrinsicDependencyDag || competingSiblings || envelope?.format === linkedIntrinsicSiblingsFormat
  const intrinsicChain = envelope?.format === linkedIntrinsicChainFormat
  const boundedChain = envelope?.format === linkedBoundedChainFormat
  const adoptingOutcome = envelope?.format === linkedAdoptingOutcomeFormat
  const adopting = adoptingOutcome || envelope?.format === linkedAdoptingChainFormat
  const intrinsicFinally = envelope?.format === linkedIntrinsicFinallyFormat
  const intrinsicAll = envelope?.format === linkedIntrinsicAllFormat
  const intrinsicRace = envelope?.format === linkedIntrinsicRaceFormat
  const intrinsicAllSettled = envelope?.format === linkedIntrinsicAllSettledFormat
  const intrinsicAny = envelope?.format === linkedIntrinsicAnyFormat
  const pendingRace = envelope?.format === linkedPendingRaceFormat
  const pendingAny = envelope?.format === linkedPendingAnyFormat
  const pendingAll = envelope?.format === linkedPendingAllFormat
  const pendingAllSettled = envelope?.format === linkedPendingAllSettledFormat
  const pendingBounded = envelope?.format === linkedPendingBoundedFormat
  const pendingSequence = envelope?.format === linkedPendingSequenceFormat
  const pendingSites = []
  let pendingCount = 2, pendingPlan = null
  const pendingOverlapRejection = envelope?.format === linkedPendingOverlapRejectionFormat
  const pendingGroups = pendingOverlapRejection || envelope?.format === linkedPendingGroupsFormat
  const intrinsicBindNull = envelope?.format === linkedIntrinsicBindNullFormat
  const intrinsicBind = intrinsicBindNull || envelope?.format === linkedIntrinsicBindFormat
  const intrinsicBindChain = envelope?.format === linkedIntrinsicBindChainFormat
  const intrinsicBindAdoption = envelope?.format === linkedIntrinsicBindAdoptionFormat
  const intrinsicBindStatus = envelope?.format === linkedIntrinsicBindStatusFormat
  const intrinsicBindProjection = intrinsicBindStatus || envelope?.format === linkedIntrinsicBindProjectionFormat
  const structural = intrinsicBindProjection || intrinsicBindAdoption || intrinsicBindChain || intrinsicBind || pendingGroups || pendingSequence || pendingBounded || pendingAllSettled || pendingAll || pendingAny || pendingRace || intrinsicAny || intrinsicAllSettled || intrinsicRace || intrinsicAll || intrinsicFinally || adopting || boundedChain || intrinsicChain || intrinsicBranch || intrinsicThen || intrinsicPromise || unifiedTwo || sequential || structuralTwo || envelope?.format === linkedStructuralSccFormat
  const chord = asyncOpen || structural || figureEight || twoChords || two || envelope?.format === linkedChordFormat
  assert(shape(envelope, jsonHostProfile || usesNamespaceJson ? 'entry,format,host,modules' : 'entry,format,modules') &&
    (jsonHostProfile || envelope.format === linkedEnvelopeFormat || ownedRecords || intrinsicSiblings || chord || syncOpen || caughtImport || joinedImport || branchImports || logicalMeta || dynamicBlocked || defaultCallable || namespaceExports) &&
    moduleId(envelope.entry) && bounded(envelope.modules, 16) && envelope.modules.length, 'Invalid linked envelope')
  let jsonHost
  if (jsonHostProfile) {
    assert(shape(envelope.host, 'imports,modules,policy') && envelope.host.policy === linkedJsonPolicy &&
      envelope.modules.length === 1, 'Invalid closed JSON host policy')
    const [importer] = envelope.modules
    assert(shape(importer, 'aliases,cells,exports,namespaces,requests,steps,url') && importer.url === envelope.entry &&
      ['aliases','cells','exports','namespaces','requests'].every((field) => tuple(importer[field], 0)) &&
      bounded(importer.steps, 16) && importer.steps.every((op) =>
        tuple(op, 2) && op[0] === 'observe' && tuple(op[1], 2) && op[1][0] === 'json-host-scalar'),
    'JSON host supports one closed source-text importer')
    jsonHost = prepareJsonImportHost({
      format: jsonImportFormat, entry: envelope.entry, modules: envelope.host.modules,
      imports: envelope.host.imports, observations: importer.steps.map((op) => op[1][1]),
    })
  }
  const modules = new Map(), cells = new Map()
  for (const m of envelope.modules) {
    assert(shape(m, 'aliases,cells,exports,namespaces,requests,steps,url') && moduleId(m.url) &&
      bounded(m.requests, 16) && bounded(m.cells) && bounded(m.aliases) && bounded(m.namespaces) &&
      bounded(m.exports) && bounded(m.steps) && !modules.has(m.url), 'Invalid linked module')
    const own = new Set()
    modules.set(m.url, { m, own })
    for (const pair of m.cells) {
      assert(tuple(pair, 2) && typeof pair[0] === 'string' && pair[0].startsWith(m.url + ':') &&
        (bindingName(pair[0].slice(m.url.length + 1)) || pair[0] === m.url + ':default') &&
        typeof pair[1] === 'boolean' && !cells.has(pair[0]), 'Invalid cell identity')
      const [id, mutable] = pair
      own.add(id)
      cells.set(id, { mutable, ready: false, value: undefined })
    }
    if(intrinsicDynamic)for(const op of m.steps)if(op?.[0]==='deferred-import-catch-bound'){
      const cell=own.has(op[1])&&cells.get(op[1])
      assert(tuple(op,3)&&cell&&!cell.mutable&&!cell.importIdentity,'Invalid linked opaque imported binding')
      cell.importIdentity=true
    }
    for (const op of m.steps) {
      if (op?.[0] !== 'hoist-default-callable' && op?.[0] !== 'eval-default-callable') continue
      const cell = cells.get(op[1])
      const factory = namespaceGraph && op[0] === 'eval-default-callable' &&
        ((tuple(op[2], 2) || (tuple(op[2], 3) && closureNumber(op[2][2]) || tuple(op[2], 4) && !['pause', 'eval', 'arguments'].includes(op[2][1]) &&
          [0, 1].includes(op[2][3]) && isClosureDelta(op[2][2]) && op[2][2]?.[1] !== op[2][1] && op[2][2]?.[2] !== op[2][1] && (!['nested-reply-call', 'retained-reply-call', 'iteration-retained-call', 'iteration-pair-call', 'iteration-batch-call', 'iteration-shared-call'].includes(op[2][2]?.[0]) || op[2][3] === 1 && !op[2][2].slice(1).includes(op[2][1])) && (!['local-program', 'suspended-local-program', 'staged-local-program', 'branch-local-program', 'join-branch-local-program', 'loop-local-program', 'loop-finally-program', 'cleanup-local-program', 'return-cleanup-program', 'catch-return-program', 'catch-finally-program', 'nested-handler-program', 'nested-finally-program'].includes(op[2][2]?.[0]) || op[2][2][3] !== op[2][1]) && (op[2][2]?.[0] !== 'staged-local-program' ||
          op[2][3] === 1 && closureStageBindings(op[2][2]).every(([binding]) => binding !== op[2][1])) &&
          (!['branch-local-program', 'join-branch-local-program'].includes(op[2][2]?.[0]) || op[2][3] === 1 &&
          op[2][2][6][2] !== op[2][1] && op[2][2]?.[7] !== op[2][1]) &&
          (!['loop-local-program', 'loop-finally-program'].includes(op[2][2]?.[0]) ||
          op[2][3] === 1 && op[2][2][6][2] !== op[2][1] && op[2][2][6][4] !== op[2][1]) &&
          (!['cleanup-local-program', 'return-cleanup-program'].includes(op[2][2]?.[0]) || op[2][3] === 1 && op[2][2][6][1] !== op[2][1]) && (!['catch-return-program', 'catch-finally-program', 'nested-handler-program', 'nested-finally-program'].includes(op[2][2]?.[0]) ||
          op[2][3] === 1 && op[2][2][6][1] !== op[2][1] && (op[2][2][0] === 'nested-finally-program' || op[2][2][6][2] !== op[2][1]) && op[2][2]?.[7]?.[1] !== op[2][1]))) &&
          op[2][0] === 'factory-create' && name(op[2][1]) ||
         tuple(op[2], 3) && op[2][0] === 'factory-call' && own.has(op[2][1]) &&
         Number.isInteger(op[2][2]) && op[2][2] >= 0 && op[2][2] <= 9999 ||
         op[0] === 'eval-default-callable' && (isBoundedRecursiveBody(op[2]) || isBoundedOrdinaryLeaf(op[2]) || (isBoundedOrdinaryCaller(op[2]) || isBoundedOrdinaryPair(op[2]) || isBoundedOrdinaryChoice(op[2]) || isBoundedExpressionBody(op[2])) && ordinaryCallees(op[2]).every(id => own.has(id))) || tuple(op[2], 5) && op[2][0] === 'closure-choice' && own.has(op[2][1]) && Number.isInteger(op[2][2]) &&
         op[2][2] >= 0 && op[2][2] <= 9999 && op[2].slice(3).every((id) => own.has(id)))
      assert(defaultCallable && tuple(op, 3) && own.has(op[1]) &&
        (factory || op[0] === 'hoist-default-callable' || op[1] === m.url + ':default') &&
        (!cell.mutable || op[0] === 'hoist-default-callable' && op[1] !== m.url + ':default') &&
        !cell.callable && (factory || Number.isInteger(op[2]) && op[2] >= 0 && op[2] <= 9999 ||
          namespaceGraph && op[0] === 'eval-default-callable' && tuple(op[2], 2) && op[2][0] === 'capture' && own.has(op[2][1])) &&
        (factory ? op[2][0] === 'factory-call' || !m.exports.some((pair) => pair[1] === op[1]) :
          m.exports.some((pair) => tuple(pair, 2) && pair[0] === 'default' && pair[1] === op[1])),
      'Invalid linked defining callable declaration')
      cell.callable = op[0]
      cell.literal = op[2]
      cell.ordinaryArity = ordinaryArity(op[2])
      cell.ordinaryRest = ordinaryRest(op[2])
      cell.ordinaryStrictTuple = ordinaryStrictTuple(op[2])
      cell.ordinaryDefault = ordinaryHasDefault(op[2])
      cell.ordinaryFirstDefault = ordinaryHasFirstDefault(op[2])
      cell.ordinaryNullable = ordinaryNullable(op[2])
      cell.ordinaryResult = ordinaryResultType(op[2])
      cell.factory = factory ? op[2][0] === 'closure-choice' ? 'factory-call' : op[2][0] : null
      const asyncFactory = factory && op[2][0] === 'factory-call' && m.steps.find(([tag, cell, descriptor]) =>
        tag === 'eval-default-callable' && cell === op[2][1] && descriptor?.[0] === 'factory-create' && descriptor.length === 4)
      cell.asyncClosure = Boolean(asyncFactory)
      cell.parameterizedClosure = Boolean(asyncFactory && Array.isArray(asyncFactory[2][2]))
      cell.stagedClosure = Boolean(asyncFactory && ['retained-reply-call', 'iteration-retained-call', 'iteration-pair-call', 'iteration-batch-call', 'iteration-shared-call', 'staged-local-program', 'branch-local-program', 'join-branch-local-program', 'loop-local-program', 'loop-finally-program', 'cleanup-local-program', 'return-cleanup-program', 'catch-return-program', 'catch-finally-program', 'nested-handler-program', 'nested-finally-program'].includes(asyncFactory[2][2]?.[0]))
      cell.replyClosure = Boolean(asyncFactory && ['nested-reply-call', 'retained-reply-call', 'iteration-retained-call', 'iteration-pair-call', 'iteration-batch-call', 'iteration-shared-call', 'argument-reply', 'numeric-expression', 'local-program', 'suspended-local-program', 'staged-local-program', 'branch-local-program', 'join-branch-local-program', 'loop-local-program', 'loop-finally-program', 'cleanup-local-program', 'return-cleanup-program', 'catch-return-program', 'catch-finally-program', 'nested-handler-program', 'nested-finally-program'].includes(asyncFactory[2][2]?.[0]))
    }
    if (ownedRecords) for (const op of m.steps) {
      if (op?.[0] === 'owned-generator-instance' || op?.[0] === 'owned-generator-request') {
        const cell = own.has(op[1]) && cells.get(op[1])
        assert(ownedGeneratorDirect && cell && !cell.ownedRecord && !cell.mutable &&
          !m.exports.some(pair=>pair[1]===op[1]), 'Invalid linked private generator binding')
        cell.ownedRecord = op[0] === 'owned-generator-instance' ? 'owned-generator-instance' : 'owned-generator-result'
        continue
      }
      if (['owned-async-instance','owned-async-request','owned-async-await'].includes(op?.[0])) {
        const cell=own.has(op[1])&&cells.get(op[1])
        assert(ownedQueuedAsync&&cell&&!cell.mutable&&!cell.ownedRecord&&!m.exports.some(pair=>pair[1]===op[1]),
          'Invalid linked private queued generator binding')
        cell.ownedRecord=op[0]==='owned-async-instance'?'owned-async-instance':op[0]==='owned-async-request'?'owned-async-ticket':'owned-generator-result'
        continue
      }
      if (op?.[0] === 'owned-async-generator-def') {
        const cell=own.has(op[1]) && cells.get(op[1])
        assert(ownedAsyncGenerator && tuple(op,3) && cell?.mutable && !cell.ownedRecord &&
          !m.exports.some(pair=>pair[1]===op[1]) && validOwnedAsyncGenerator(op[2],ownedAsyncCompletion,ownedQueuedAsync),'Invalid linked intrinsic async generator declaration')
        cell.ownedRecord='owned-async-generator'
        cell.ownedAsyncGenerator=op[2]
        continue
      }
      if (op?.[0] === 'owned-generator-def') {
        const cell = own.has(op[1]) && cells.get(op[1])
        assert(ownedGenerator && tuple(op, 3) && cell && !cell.ownedRecord && cell.mutable &&
          !m.exports.some(pair => pair[1] === op[1]) && validOwnedGeneratorPlan(op[2],ownedGeneratorDirect), 'Invalid linked owned generator declaration')
        cell.ownedRecord = 'owned-generator'
        cell.ownedGenerator = op[2]
        continue
      }
      if(asyncIterator&&op?.[0]==='owned-async-iterator-def'||resumableIterator&&op?.[0]==='owned-iterator-def'){
        const cell=own.has(op[1])&&cells.get(op[1])
        assert(cell&&!cell.mutable&&!cell.ownedRecord&&!m.exports.some(pair=>pair[1]===op[1]),
          'Invalid linked bounded resumable owned iterator declaration')
        cell.ownedRecord='owned-iterable'
        continue
      }
      if (op?.[0] === 'owned-iterator-def') {
        const cell = own.has(op[1]) && cells.get(op[1])
        assert(ownedCustomIterator && tuple(op, 3) && cell && !cell.ownedRecord && !cell.mutable &&
          !m.exports.some(pair => pair[1] === op[1]) && validOwnedIterator(op[2]), 'Invalid linked owned IteratorRecord declaration')
        cell.ownedRecord = 'owned-iterable'
        continue
      }
      if (op?.[0] === 'owned-array-bind') {
        assert(ownedBinding && tuple(op, 3) && validOwnedArrayPattern(op[2], id =>
          own.has(id) && !cells.get(id).mutable && !cells.get(id).ownedRecord), 'Invalid linked owned array binding declaration')
        for (const [kind, id] of op[2]) if (kind === 'rest') cells.get(id).ownedRecord = 'array'
        continue
      }
      if (op?.[0] === 'owned-array-def') {
        const cell = own.has(op[1]) && cells.get(op[1])
        assert(ownedArrays && tuple(op, 3) && cell && !cell.mutable && !cell.ownedRecord &&
          validOwnedArrayElements(op[2], ref => ownedSpread && own.has(ref)), 'Invalid linked owned array declaration')
        cell.ownedRecord = 'array'
        continue
      }
      if (op?.[0] === 'owned-symbol-def' || op?.[0] === 'owned-symbol-alias') {
        const cell = own.has(op[1]) && cells.get(op[1]), mutable = op[0] === 'owned-symbol-alias'
        assert(ownedKeys && tuple(op, 3) && cell && !cell.ownedRecord && !m.exports.some(pair => tuple(pair, 2) && pair[1] === op[1]) && cell.mutable === mutable,
          'Invalid owned symbol declaration')
        cell.ownedRecord = mutable ? 'symbol-alias' : 'symbol'
        continue
      }
      if (['owned-class-def', 'owned-class-construct', 'owned-derived-class-def', 'owned-private-class-def', 'owned-derived-private-class-def'].includes(op?.[0])) {
        const cell = own.has(op[1]) && cells.get(op[1]), kind = op[0] === 'owned-class-construct' ? 'instance' : 'class'
        assert(ownedClasses && (op[0] === 'owned-derived-private-class-def' ? ownedDerivedPrivate && tuple(op, 6) : op[0] === 'owned-derived-class-def' ? ownedDerived && tuple(op, 5) :
          op[0] === 'owned-private-class-def' ? ownedPrivate && tuple(op, 5) : tuple(op, 4)) && cell && !cell.ownedRecord && cell.mutable === (kind === 'class'),
          'Invalid linked scoped owned class declaration or instance')
        cell.ownedRecord = kind
        continue
      }
      if (op?.[0] === 'owned-record-prototype') {
        const cell = own.has(op[1]) && cells.get(op[1])
        assert(ownedPrototypes && tuple(op, 3) && cell && !cell.mutable && !cell.ownedRecord,
          'Invalid linked owned prototype record declaration')
        cell.ownedRecord = 'prototype'
        continue
      }
      if (op?.[0] === 'owned-record-alias' || ownedMethods && op?.[0] === 'owned-method-extract') {
        const cell = own.has(op[1]) && cells.get(op[1])
        assert(ownedAliases && tuple(op, op[0] === 'owned-method-extract' ? 4 : 3) && cell && !cell.mutable && !m.exports.some(pair => tuple(pair, 2) && pair[1] === op[1]) &&
          !cell.ownedRecord, 'Invalid linked private owned record alias')
        cell.ownedRecord = 'alias'
        continue
      }
      if (op?.[0] !== 'owned-record-def') continue
      const cell = own.has(op[1]) && cells.get(op[1])
      assert(cell && !cell.ownedRecord && (tuple(op, 3) && (['empty', 'var'].includes(op[2]) || !ownedOrdinary && ownedCallables && op[2] === 'callable') ||
          ownedOrdinary && tuple(op, 4) && op[2] === 'ordinary' && validOwnedOrdinary(op[3], ownedMethods, null, null, ownedDefaults)) &&
        cell.mutable === (op[2] !== 'empty'), 'Invalid linked owned record declaration')
      cell.ownedRecord = op[2]
      cell.ownedCallable = ['callable', 'ordinary'].includes(op[2])
      cell.ownedBody = op[2] === 'ordinary' ? op[3] : undefined
      if (ownedDefaults && hasOwnedArrayDefaults(cell.ownedBody)) cell.ownedDefaults = true
      cell.ownedArity = cell.ownedBody ? ownedArity(cell.ownedBody) : cell.ownedCallable ? 1 : null
    }
    assert(ordered(m.cells, ([id]) => id), 'Noncanonical cells')
  }
  assert(ordered(envelope.modules, (m) => m.url) && modules.has(envelope.entry), 'Noncanonical modules or missing entry')
  const namespaceJson = usesNamespaceJson ? prepareNamespaceJsonHost(envelope.host, modules) : undefined
  for (const { m: { requests } } of modules.values()) {
    assert(new Set(requests).size === requests.length &&
      requests.every((dep) => moduleId(dep) && modules.has(dep)), 'Invalid linked request')
  }
  // Keep original reachability available to the cell/provenance checks.
  // This is bounded by module count independently of cycle shape.
  const reachable = new Map()
  function lineage(url) {
    if (reachable.has(url)) return reachable.get(url)
    const result = new Set()
    const visit = (member) => {
      if (result.has(member)) return
      result.add(member)
      for (const dep of modules.get(member).m.requests) visit(dep)
    }
    visit(url)
    reachable.set(url, result)
    return result
  }
  const cyclic = new Map()
  for (const [url, { m }] of modules) {
    assert(!m.requests.includes(url), 'Linked v1 requires acyclic requests or a closed SCC of 2–8 modules')
    const peers = [...lineage(url)].filter((node) => node !== url && lineage(node).has(url))
    assert(peers.length < 8, 'Linked v1 requires acyclic requests or a closed SCC of 2–8 modules')
    if (peers.length) cyclic.set(url, peers)
  }
  let root, last, openAwaitOwner, openLeaf
  const ring = new Set()
  if (cyclic.size) {
    assert((cyclic.size >= 2 && cyclic.size <= 8) &&
      [...cyclic.values()].every((peers) => peers.length === cyclic.size - 1),
      'Linked v1 requires acyclic requests or one closed SCC')
    const evaluationRoot=deferredCondensation ? modules.get(envelope.entry).m.steps.find(op=>op[0]==='deferred-import-catch-bound')?.[2] : envelope.entry
    assert(modules.has(evaluationRoot), 'Invalid linked evaluation root')
    root = [...lineage(evaluationRoot)].find((url) => cyclic.has(url))
    assert(root, cyclic.size === 2 ? 'Linked paired SCC must be reachable' : 'Linked SCC must be reachable')
    if (syncOpen || defaultCallable || namespaceExports) {
      assert(cyclic.size <= 5 && lineage(envelope.entry).size === modules.size &&
        (defaultCallable || namespaceExports || [...cyclic].some(([url]) => modules.get(url).m.requests.some((dep) => !cyclic.has(dep)))),
      defaultCallable || namespaceExports ? 'Expected one reachable bounded synchronous SCC' : 'Expected one reachable bounded open synchronous SCC')
      for (const url of cyclic.keys()) ring.add(url)
    } else if (asyncOpen) {
      assert(cyclic.size <= 5 && lineage(envelope.entry).size === modules.size,
        'Expected one reachable bounded async open SCC')
      const outside = []
      const next = new Map()
      for (const [url] of cyclic) {
        ring.add(url)
        const internal = modules.get(url).m.requests.filter((dep) => cyclic.has(dep))
        assert(internal.length === 1, 'Async open SCC requires a simple internal ring')
        next.set(url, internal[0])
        for (const dep of modules.get(url).m.requests) if (!cyclic.has(dep)) outside.push([url, dep])
      }
      let tail = root
      while (next.get(tail) !== root) tail = next.get(tail)
      assert(outside.length === 1 && outside[0][0] === tail && modules.get(outside[0][1]).m.requests.length === 0,
        'Async open SCC requires one outgoing leaf edge in the final DFS member')
      openAwaitOwner = tail
      openLeaf = outside[0][1]
    } else if (chord) {
      assert(cyclic.size >= (structural ? 2 : 3) && cyclic.size <= (structural || twoChords || figureEight ? 5 : 4), structural ? 'Closed SCC width unsupported' : 'Chord SCC width unsupported')
      let extra = 0
      for (const url of cyclic.keys()) {
        const req = modules.get(url).m.requests
        assert(req.length >= 1 && req.length <= (structural || twoChords ? 3 : 2) && req.every((d) => cyclic.has(d)), 'Chord SCC must be closed')
        extra += req.length - 1
        ring.add(url)
      }
      if (structural) assert(extra <= 3, 'Closed SCC internal edge budget exceeded')
      else assert(extra === (twoChords ? 2 : 1), twoChords ? 'Expected exactly two chords' : 'Expected exactly one chord')
      if (figureEight) {
        const inDegrees = new Map([...ring].map((url) => [url, 0]))
        const hubs = [...ring].filter((url) => modules.get(url).m.requests.length === 2)
        for (const url of ring) for (const dep of modules.get(url).m.requests) {
          inDegrees.set(dep, inDegrees.get(dep) + 1)
        }
        // A strongly connected graph with one common degree-2 hub and
        // every other vertex degree 1 in each direction is precisely two
        // simple directed cycles sharing only that hub.
        assert(hubs.length === 1 && [...inDegrees].every(([url, degree]) =>
          degree === (url === hubs[0] ? 2 : 1)), 'Figure-eight requires one shared cycle hub')
      }
      if (twoChords) {
        // At most 5 vertices. Require a spanning directed cycle, not merely
        // excess edges (which would also admit a figure-eight SCC).
        const seen = new Set([root])
        function spanningCycle(url) {
          if (seen.size === ring.size) return modules.get(url).m.requests.includes(root)
          for (const dep of modules.get(url).m.requests) {
            if (seen.has(dep)) continue
            seen.add(dep)
            if (spanningCycle(dep)) return true
            seen.delete(dep)
          }
          return false
        }
        assert(spanningCycle(root), 'Two-chord SCC requires a spanning directed cycle')
      }
    } else {
    let member = root
    do {
      assert(cyclic.has(member) && !ring.has(member), 'Linked SCC must form one closed directed ring')
      ring.add(member)
      last = member
      const req = modules.get(member).m.requests
      assert(req.length === 1 && cyclic.has(req[0]), cyclic.size === 2 ?
        'Linked v1 requires acyclic requests or a closed two-module SCC' :
        'Linked v1 requires acyclic requests or a closed simple ring')
      member = req[0]
    } while (member !== root)
    assert(ring.size === cyclic.size, 'Incomplete linked SCC ring')
    }
  }
  // Cut only the DFS back edge to the root. Outside requests wait on the
  // CycleRoot, while raw dependencies still govern linked cell provenance.
  const scheduled = new Map([...modules].map(([url, { m }]) => [url,
    !root ? m.requests : url === last ? [] : ring.has(url) ? m.requests :
      [...new Set(m.requests.map((dep) => ring.has(dep) ? root : dep))],
  ]))
  if (syncOpen || defaultCallable || namespaceExports) {
    assert(defaultCallable || namespaceExports || root, 'Expected one reachable bounded open synchronous SCC')
    // For synchronous evaluation, requests to active DFS ancestors do not
    // wait. All other edges retain source order, including outgoing SCC
    // edges. This intentionally does not model async-parent release.
    const done = new Set(), active = new Set()
    function schedule(url) {
      if (done.has(url)) return
      active.add(url)
      const edges = []
      for (const dep of modules.get(url).m.requests) {
        if (active.has(dep)) continue
        edges.push(dep)
        schedule(dep)
      }
      scheduled.set(url, edges)
      active.delete(url)
      done.add(url)
    }
    schedule(envelope.entry)
  }
  let pauses = 0, imports = 0, namespaceCalls = 0
  const namespaceReads = [], callableRoutes = []
  let namespaceKeysUsed = false
  const exported = (s) => ownedRecords ? ownedRecordName(s) : unicode ? unicodeExportName(s) : quoted ? quotedExportName(s) : s === 'default' || name(s)
  const namespaceRef = (value) => tuple(value, 2) && value[0] === 'namespace' && moduleId(value[1])
  // Re-resolve a bounded source route against the admitted namespace tables.
  // An object is a reference to one module record, never a serialized object.
  function namespaceRoute(owner, parts) {
    assert(Array.isArray(parts) && parts.length >= 1 && parts.length <= 5 &&
      name(parts[0]) && parts.slice(1).every(exported), 'Invalid linked namespace route')
    const [alias, ...path] = parts
    const m = modules.get(owner).m
    const target = m.namespaces.find(([n]) => n === alias)?.[1]
    let current = target ? ['namespace', target] : m.aliases.find(([n]) => n === alias)?.[1]
    assert(namespaceRef(current), 'Expected linked namespace root')
    for (const member of path) {
      assert(namespaceRef(current), 'Expected intermediate linked namespace')
      current = modules.get(current[1]).m.exports.find(([n]) => n === member)?.[1]
      assert(current !== undefined, 'Absent linked namespace export')
    }
    return current
  }
  const pausedModules = new Set(), deferredTargets = new Set()
  let joinTarget, deferredIntrinsicDag
  const intrinsicErrorOwners=new Set()
  const importOwners = new Set(), intrinsicRequests = new Map()
  for (const [url, { m, own }] of modules) {
    const graph = lineage(url)
    const visible = new Set(own)
    const validCell = (id) => typeof id === 'string' && cells.has(id) && graph.has(id.split(':')[0])
    const pairs = (items, checkName, local) => {
      assert(ordered(items, ([n]) => n), 'Noncanonical name table')
      for (const pair of items) {
        assert(tuple(pair, 2) && checkName(pair[0]) && (validCell(pair[1]) ||
          namespaceExports && namespaceRef(pair[1]) && graph.has(pair[1][1])), 'Unknown or unreachable cell or namespace')
        if (ownedKeys && typeof pair[1] === 'string') assert(!['symbol', 'symbol-alias'].includes(cells.get(pair[1]).ownedRecord),
          'Owned Symbol cannot enter a module name table')
        if (ownedAliases && typeof pair[1] === 'string') {
          assert(cells.get(pair[1]).ownedRecord !== 'alias', 'Private owned alias cannot enter a name table')
        }
        if (ownedCallables && typeof pair[1] === 'string' && cells.get(pair[1]).ownedRecord && !own.has(pair[1])) {
          const owner = modules.get(pair[1].split(':')[0])
          assert(local && owner.m.exports.some(p => tuple(p, 2) && p[1] === pair[1]),
            'Linked foreign owned reference must be exported by its owner')
        }
        if (local && typeof pair[1] === 'string') visible.add(pair[1])
      }
    }
    pairs(m.exports, exported, false)
    pairs(m.aliases, bindingName, true)
    assert(ordered(m.namespaces, ([n]) => n), 'Noncanonical namespace table')
    for (const ns of m.namespaces) {
      assert(tuple(ns, 2) && name(ns[0]) && moduleId(ns[1]) && graph.has(ns[1]), 'Invalid linked namespace')
      pairs(modules.get(ns[1]).m.exports, exported, true)
    }
    const deferred = new Set()
    const declared = new Set([...m.aliases.map(([n]) => n), ...m.namespaces.map(([n]) => n),
      ...m.cells.map(([id]) => id.slice(url.length + 1))])
    for (const op of m.steps) {
      if(op?.[0]==='deferred-import-catch-bound'){
        assert(intrinsicDynamic&&tuple(op,3)&&own.has(op[1])&&cells.get(op[1]).importIdentity&&!importOwners.has(url)&&
          moduleId(op[2])&&op[2]!==url&&modules.has(op[2])&&(intrinsicDynamicDag||!modules.get(op[2]).m.requests.length)&&(sharedIntrinsicDag||!joinTarget||joinTarget===op[2]),
          'Invalid bound linked intrinsic module import')
        importOwners.add(url);deferredTargets.add(op[2]);intrinsicRequests.set(url,op[2]);if(!sharedIntrinsicDag)joinTarget=op[2];imports++
        continue
      }
      if (op?.[0] === 'deferred-import-join') {
        assert(joinedImport && !joinTarget && url === envelope.entry && tuple(op, 3) &&
          tuple(op[1], 2) && new Set(op[1]).size === 2 && op[1].every((alias) =>
            name(alias) && alias !== 'observe' && alias !== 'pause' && !declared.has(alias) && !deferred.has(alias)) &&
          moduleId(op[2]) && op[2] !== url && modules.has(op[2]) && modules.get(op[2]).m.requests.length === 0,
        'Invalid joined bundle imports')
        for (const alias of op[1]) deferred.add(alias)
        deferredTargets.add(op[2])
        joinTarget = op[2]
        imports += 2
        continue
      }
      if (op?.[0] !== 'deferred-import' && op?.[0] !== 'deferred-import-catch') continue
      assert(!intrinsicDynamic && !joinedImport && tuple(op, 3) && (op[0] === 'deferred-import-catch') === (caughtImport || branchImports) && (branchImports ? url !== envelope.entry : url === envelope.entry) && name(op[1]) && op[1] !== 'observe' && op[1] !== 'pause' &&
        !declared.has(op[1]) && !deferred.has(op[1]) && moduleId(op[2]) && op[2] !== url &&
        (!(caughtImport || branchImports) || modules.has(op[2]) && !modules.get(op[2]).m.requests.length) &&
        ++imports <= 8, 'Invalid deferred bundle import')
      if (branchImports) {
        assert(!importOwners.has(url) && (!joinTarget || joinTarget === op[2]), 'Expected distinct importer modules and shared target')
        importOwners.add(url)
        joinTarget = op[2]
      }
      deferred.add(op[1])
      if (modules.has(op[2])) deferredTargets.add(op[2])
    }
    if (namespaceJson) assert(namespaceJson.aliases(url).every((alias) => !declared.has(alias)),
      'JSON binding collides with linked source text')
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
    const validateValue = (v, instruction) => {
      if (ownedArrays && v?.[0] === 'owned-reflect-define-data') {
        assert(tuple(v, 4) && readyOwned.has(v[1]) && admittedKey(v[2]) && validOwnedDescriptor(v[3]),
          'Invalid linked owned Reflect data descriptor definition')
        return
      }
      if (ownedIntegrity && v?.[0] === 'owned-is-extensible') {
        assert(tuple(v, 2) && readyOwned.has(v[1]), 'Invalid linked owned extensibility query')
        return
      }
      if (ownedDescriptors && v?.[0] === 'owned-descriptor-flag') {
        assert(tuple(v, 4) && readyOwned.has(v[1]) && admittedKey(v[2]) && ownedDataFlags.includes(v[3]),
          'Invalid linked owned data descriptor flag query')
        return
      }
      if (ownedOwnKeys && v?.[0] === 'owned-key-at-is') {
        assert(tuple(v, 4) && readyOwned.has(v[1]) && Number.isSafeInteger(v[2]) && v[2] >= 0 && v[2] < 24 &&
          (symbolKey(v[3]) || validOwnedScalarLiteral(['owned-string', v[3]])), 'Invalid linked owned scalar key query')
        return
      }
      if (ownedSetters && v?.[0] === 'owned-set' || ownedUpdates && v?.[0] === 'owned-update-add') {
        assert(tuple(v, 4) && readyOwned.has(v[1]) && admittedKey(v[2]) && !['owned-set', 'owned-update-add'].includes(v[3]?.[0]),
          'Invalid linked owned Set operand')
        validateValue(v[3], instruction)
        return
      }
      if (ownedMethods && v?.[0] === 'owned-member-call') {
        const arity = slotArity(v[1], v[2])
        const args = v[3]
        assert(tuple(v, 4) && own.has(v[1]) && admittedKey(v[2]) && Array.isArray(args) && arity === args.length &&
          (ownedArguments ? Array.from(args).every(tree => validOwnedArgumentTree(tree, {
            symbol: symbolKey, assignSymbol: (a, b) => symbols.get(a) === 'mutable' && symbols.get(b) === 'symbol',
            read: ref => readyOwned.has(ref) && own.has(ref),
            assign: (owner, key, target) => {
              const cell = readyOwned.has(target) && own.has(target) && cells.get(target)
              return own.has(owner) && readyOwned.has(owner) && cell?.ownedCallable && slotArity(owner, key) === cell.ownedArity
            },
          })) : validOwnedActuals(args)), 'Invalid linked owned member call operand')
        return
      }
      if (ownedSpread && v?.[0] === 'owned-spread-call') {
        const target = visible.has(v[1]) && cells.get(v[1]), args = v[2]
        assert(tuple(v, 3) && target?.ownedCallable && Array.isArray(args) && args.length >= 1 && args.length <= 2 &&
          args.some(a => a?.[0] === 'owned-array-spread') && Array.from(args).every(a =>
            tuple(a, 2) && (a[0] === 'owned-array-spread' ? readyArrays.has(a[1]) : a[0] === 'number' && validOwnedScalarLiteral(a)) ||
            tuple(a, 3) && a[0] === 'owned-property' && own.has(a[1]) && readyOwned.has(a[1]) && admittedKey(a[2])),
          'Invalid owned spread call operand')
        return
      }
      if (ownedCallables && v?.[0] === 'owned-call') {
        const target = visible.has(v[1]) && cells.get(v[1])
        assert(tuple(v, 3) && target?.ownedCallable && (ownedOrdinary ? validOwnedActuals(v[2]) && target.ownedArity === v[2].length
          : validOwnedScalarLiteral(['number', v[2]])), 'Invalid linked owned call operand')
        return
      }
      if (ownedNested && v?.[0] === 'owned-path') {
        assert(tuple(v, 3) && visible.has(v[1]) && cells.get(v[1]).ownedRecord && !['class', 'symbol', 'symbol-alias', 'owned-iterable', 'owned-generator', 'owned-generator-instance', 'owned-generator-result', 'owned-async-generator', 'owned-async-instance', 'owned-async-ticket'].includes(cells.get(v[1]).ownedRecord) && ownedRecordPath(v[2]), 'Invalid linked owned nested projection')
        return
      }
      if (v?.[0] === 'owned-generator-result-get') {
        assert(ownedGeneratorDirect && tuple(v,3) && readyGeneratorResults.has(v[1]) && ['value','done'].includes(v[2]),
          'Invalid linked generator result projection')
        return
      }
      if (ownedRecords && v?.[0] === 'owned-property') {
        assert(tuple(v, 3) && visible.has(v[1]) && cells.get(v[1]).ownedRecord && !['class', 'symbol', 'symbol-alias', 'owned-iterable', 'owned-generator', 'owned-generator-instance', 'owned-generator-result', 'owned-async-generator', 'owned-async-instance', 'owned-async-ticket'].includes(cells.get(v[1]).ownedRecord) && admittedKey(v[2]),
          'Invalid linked owned scalar projection')
        return
      }
      if (ownedRecords && validOwnedScalarLiteral(v)) return
      if (namespaceGraph && v?.[0] === 'closure-identical') {
        assert(tuple(v, 3) && v.slice(1).every((id) => visible.has(id) && cells.get(id)?.factory === 'factory-call'),
          'Expected two visible linked closures for identity comparison')
        return
      }
      if (namespaceGraph && v?.[0] === 'call-recursive') {
        assert(tuple(v, 3) && own.has(v[1]) && boundedNumericCallable(cells.get(v[1]).factory) && cells.get(v[1]).ordinaryArity === 1 && !cells.get(v[1]).ordinaryRest &&
          boundedRecursiveArgument(v[2]), 'Invalid linked recursive argument')
        callableRoutes.push({ module: url, instruction, cell: v[1], result: cells.get(v[1]).ordinaryResult })
        return
      }
      if (namespaceGraph && ['call-default', 'call-namespace-default'].includes(v?.[0])) {
        assert(tuple(v, 2), 'Invalid linked bounded callable operation')
        const path = v[0] === 'call-namespace-default'
        let id = v[1]
        if (path) {
          assert(Array.isArray(id) && id.length >= 2, 'Expected bounded callable through namespace')
          id = namespaceRoute(url, id)
        }
        const cell = cells.get(id)
        assert(cell?.callable && !cell.asyncClosure && cell.factory !== 'factory-create' && !boundedNumericCallable(cell.factory) && (path || visible.has(id) &&
          (own.has(id) ? id !== url + ':default' && (cell.callable === 'hoist-default-callable' || cell.factory === 'factory-call') :
            m.aliases.some(([, target]) => target === id))), 'Expected linked bounded callable')
        callableRoutes.push({ module: url, instruction, cell: id, result: 'number' })
        if (path) namespaceReads.push([url, id])
        return
      }
      if (v?.[0] === 'json-count') {
        assert(tuple(v, 2) && namespaceJson?.has(url, v[1]), 'Unbound scoped JSON alias')
        return
      }
      if (v?.[0] === 'namespace-keys') {
        assert(unicode && tuple(v, 2) && namespaceRef(namespaceRoute(url, [v[1]])), 'Invalid linked namespace keys')
        namespaceKeysUsed = true
        return
      }
      if (v?.[0] === 'namespace-path') {
        assert(namespaceExports && tuple(v, 2), 'Invalid linked namespace operand')
        const target = namespaceRoute(url, v[1])
        assert(validCell(target) && !cells.get(target).callable, 'Linked namespace object is not a portable value')
        if (namespaceAsync) namespaceReads.push([url, target])
        return
      } else if (v?.[0] === 'namespace-identical') {
        assert(namespaceExports && tuple(v, 3) && namespaceRef(namespaceRoute(url, v[1])) &&
          namespaceRef(namespaceRoute(url, v[2])), 'Linked namespace identity requires namespaces')
        return
      }
      if (tuple(v, 3) && (v[0] === 'deferred-member' || v[0] === 'deferred-has')) {
        assert(!caughtImport && !joinedImport && !branchImports && deferred.has(v[1]) && exported(v[2]), 'Invalid deferred namespace operand')
        return
      }
      if (tuple(v, 3) && v[0] === 'deferred-same') {
        assert(deferred.has(v[1]) && deferred.has(v[2]), 'Invalid deferred namespace identity')
        return
      }
      if(v?.[0]==='import-cell-identical'){
        assert(intrinsicDynamic&&tuple(v,3)&&v.slice(1).every(id=>visible.has(id)&&cells.get(id).importIdentity),
          'Expected linked opaque import-result operands')
        return
      }
      assert(tuple(v, 2) && ((v[0] === 'cell' && visible.has(v[1]) && !cells.get(v[1]).callable && !cells.get(v[1]).importIdentity && !cells.get(v[1]).ownedRecord) ||
        (v[0] === 'boolean' && typeof v[1] === 'boolean') ||
        (v[0] === 'number' && Number.isInteger(v[1]) && v[1] >= 0 && v[1] <= 9999)), 'Invalid linked operand')
    }
    const groups = pendingGroupSites(m.steps)
    if (groups.length) {
      assert(pendingGroups && groups.every(({ label }) => !declared.has(label) && label !== 'pending' && label !== 'pause' &&
        label !== 'observe'), 'Invalid linked pending group bindings')
      pendingSites.push(...groups.map((group) => ({ ...group, owner: url })))
    }
    const methodSlots = createOwnedMethodBindings(), accessorSlots = new Set(), classPlans = new Map(), derivedPlans = new Set()
    const readyArrays = new Set(), readyIterators = new Set(), generatorRequests = new Map(), readyGeneratorResults = new Set()
    const asyncDirect=ownedQueuedAsync&&checkOwnedAsyncDirect(ownedQueuedAsyncTapes)
    const initialization = new Set(), readyOwned = new Set([...own].filter(id => ['callable', 'ordinary'].includes(cells.get(id).ownedRecord)))
    for (const [instruction, op] of m.steps.entries()) {
      assert(Array.isArray(op), 'Unsupported linked instruction')
      const [tag, dest, src] = op
      if (ownedRecords && tag === 'owned-record-def') {
        assert(!initialization.has(dest), 'Duplicate linked owned record declaration')
        initialization.add(dest)
        if (src === 'empty') readyOwned.add(dest)
        continue
      }
      if (tag === 'owned-generator-instance') {
        assert(ownedGeneratorDirect && tuple(op,4) && !initialization.has(dest) && own.has(src) &&
          cells.get(src).ownedGenerator && ownedGeneratorInput(op[3]), 'Invalid linked owned generator instance')
        initialization.add(dest)
        generatorRequests.set(dest,0)
        continue
      }
      if (tag === 'owned-generator-request') {
        const issued = generatorRequests.get(src)
        assert(ownedGeneratorDirect && tuple(op,5) && !initialization.has(dest) && issued < ownedGeneratorRequestLimit &&
          ['next','return'].includes(op[3]) && ownedGeneratorValue(op[4]), 'Invalid linked owned generator request')
        initialization.add(dest)
        generatorRequests.set(src,issued+1)
        readyGeneratorResults.add(dest)
        continue
      }
      if (tag === 'owned-generator-def') {
        assert(ownedGenerator && own.has(dest) && !initialization.has(dest), 'Duplicate linked generator declaration')
        initialization.add(dest)
        continue
      }
      if (tag === 'owned-iterator-def') {
        assert((ownedCustomIterator||resumableIterator) && own.has(dest) && !initialization.has(dest), 'Duplicate linked iterator declaration')
        initialization.add(dest)
        readyIterators.add(dest)
        continue
      }
      if(['owned-async-instance','owned-async-request','owned-async-await'].includes(tag)){
        assert(ownedQueuedAsync && !initialization.has(dest) &&
          (tag==='owned-async-instance' ? tuple(op,4)&&own.has(src)&&cells.get(src).ownedAsyncGenerator&&asyncDirect.instance(dest,op[3]) :
           tag==='owned-async-request' ? tuple(op,5)&&asyncDirect.request(dest,src,op[3],op[4]) : tuple(op,3)&&asyncDirect.await(src)),
          'Invalid linked queued async generator operation')
        initialization.add(dest)
        if(tag==='owned-async-await')readyGeneratorResults.add(dest)
        continue
      }
      if(asyncIterator&&asyncIteratorOps.includes(tag)){
        if(tag==='owned-async-iterator-def')initialization.add(dest)
        if(tag==='owned-async-iterator-loop'){
          const output=ownedComposition.output
          assert(own.has(output)&&cells.get(output).mutable&&initialization.has(output),'Invalid linked async iterator result cell')
        }
        continue
      }
      if (tag === 'owned-async-generator-def' || tag === 'owned-for-await' || tag === 'owned-async-pulse') {
        assert(ownedAsyncGenerator && (tag==='owned-async-generator-def' ? own.has(dest) && !initialization.has(dest) :
          tag==='owned-async-pulse' ? tuple(op,2)&&asyncPulseValues(dest) : !ownedQueuedAsync&&tuple(op,3)&&
          validOwnedAsyncHead(dest,id=>own.has(id)&&cells.get(id).ownedAsyncGenerator) &&
          validOwnedEarlyAsyncBody(src, body=>validOwnedForOfBody(body,id=>readyArrays.has(id),true),ownedAsyncCompletion)),
          'Invalid linked owned intrinsic async operation')
        if(tag==='owned-async-generator-def')initialization.add(dest)
        continue
      }
      if (tag === 'owned-for-of') {
        assert(ownedIteration && tuple(op, 3) && (readyArrays.has(dest) || ownedCustomIterator && readyIterators.has(dest) ||
           ownedGenerator && tuple(dest,3) && dest[0]==='generator-call' && own.has(dest[1]) &&
           cells.get(dest[1]).ownedGenerator && ownedGeneratorInput(dest[2])) &&
          validOwnedForOfBody(src, id => readyArrays.has(id), ownedCustomIterator),
          'Invalid linked owned for-of operands')
        continue
      }
      if (ownedBinding && tag === 'owned-array-bind') {
        assert(readyArrays.has(dest) && validOwnedArrayPattern(src, (id, kind) =>
          own.has(id) && !initialization.has(id) && (kind === 'rest' ? cells.get(id).ownedRecord === 'array' &&
            !m.exports.some(pair => pair[1] === id) : !cells.get(id).ownedRecord)), 'Invalid linked owned array binding operands')
        for (const [kind, id] of src) if (kind !== 'elision') {
          initialization.add(id)
          if (kind === 'rest') { readyArrays.add(id); readyOwned.add(id) }
        }
        continue
      }
      if(resumableIterator&&resumableIteratorOps.includes(tag)){
        const output=ownedComposition.output
        assert(own.has(output)&&cells.get(output).mutable&&initialization.has(output),'Invalid linked iterator result cell')
        ++pauses
        continue
      }
      if(loopResume&&loopOps.includes(tag)){
        if(['owned-loop-symbol-def','owned-loop-symbol-table','owned-loop-record-def','owned-loop-error-def','owned-loop-array-read'].includes(tag)){
          assert(own.has(dest)&&!cells.get(dest).mutable&&!initialization.has(dest),'Invalid linked async for-of result binding')
          initialization.add(dest)
        }else pauses+=loopAwaitInner||loopAwaitCatch?3:loopAwaitCleanup?2:1
        continue
      }
      if(cursorResume&&cursorOps.includes(tag)){
        if(tag!=='owned-cursor-set'){
          assert(own.has(dest)&&!cells.get(dest).mutable&&!initialization.has(dest),'Invalid linked owned cursor/result binding')
          initialization.add(dest)
        }
        continue
      }
      if (ownedArrays && tag === 'owned-array-def') {
        assert(!initialization.has(dest) && validOwnedArrayElements(src, ref => ownedSpread && readyArrays.has(ref)),
          'Invalid linked ready owned array operand')
        readyArrays.add(dest)
        initialization.add(dest)
        readyOwned.add(dest)
        continue
      }
      if (ownedKeys && ['owned-symbol-def', 'owned-symbol-alias'].includes(tag)) {
        const alias = tag === 'owned-symbol-alias'
        assert(!initialization.has(dest) && (alias ? symbols.get(src) === 'symbol' : validOwnedScalarLiteral(['owned-string', src])) &&
          (alias || [...symbols.values()].filter(role => role === 'symbol').length < 4), 'Invalid linked Symbol definition')
        initialization.add(dest)
        symbols.set(dest, alias ? 'mutable' : 'symbol')
        continue
      }
      if (ownedClasses && (tag === 'owned-class-def' || ownedPrivate && tag === 'owned-private-class-def')) {
        const proto = ownedClassPrototypeKey(dest), methods = op[3]
        assert(!initialization.has(dest) && (tag === 'owned-private-class-def' ? validOwnedPrivateClass(src, methods, op[4]) :
          validOwnedClass(src, methods)), 'Invalid linked owned class descriptor')
        initialization.add(dest)
        classPlans.set(dest, proto)
        for (const [key, body] of methods) methodSlots.install(proto, key, ownedArity(body))
        continue
      }
      if (ownedDerived && (tag === 'owned-derived-class-def' || ownedDerivedPrivate && tag === 'owned-derived-private-class-def')) {
        const proto = ownedClassPrototypeKey(dest), methods = op[4], field = op[5]
        assert(!initialization.has(dest) && classPlans.has(src) && !derivedPlans.has(src) &&
          (tag !== 'owned-derived-private-class-def' || ownedPrivateName(field)) &&
          validOwnedDerived(op[3], methods, ownedSuperMethods ? (key, arity) =>
            methodSlots.arity(classPlans.get(src), key) === arity : null, field ?? null) && methodSlots.prototype(proto, classPlans.get(src)), 'Invalid linked owned derived class descriptor')
        initialization.add(dest)
        classPlans.set(dest, proto)
        derivedPlans.add(dest)
        for (const [key, body] of methods) methodSlots.install(proto, key, ownedArity(body))
        continue
      }
      if (ownedClasses && tag === 'owned-class-construct') {
        const proto = classPlans.get(src)
        assert(!initialization.has(dest) && proto && (validOwnedScalarLiteral(['number',op[3]]) ||
          importedConstructor&&op[3]?.[0]==='cell'&&visible.has(op[3][1])&&!own.has(op[3][1])) &&
          methodSlots.prototype(dest, proto), 'Invalid linked owned Construct operand')
        initialization.add(dest)
        readyOwned.add(dest)
        continue
      }
      if (ownedPrototypes && tag === 'owned-record-prototype') {
        assert(!initialization.has(dest) && own.has(src) && readyOwned.has(src) && !cells.get(src).ownedCallable &&
          methodSlots.prototype(dest, src), 'Invalid linked owned prototype chain')
        initialization.add(dest)
        readyOwned.add(dest)
        continue
      }
      if (ownedIntegrity && tag === 'owned-integrity') {
        assert(tuple(op, 3) && readyOwned.has(dest) && ['preventExtensions', 'seal', 'freeze'].includes(src),
          'Invalid linked owned integrity operation')
        continue
      }
      if (ownedDescriptors && tag === 'owned-define-data') {
        assert(tuple(op, 4) && readyOwned.has(dest) && admittedKey(src) && validOwnedDescriptor(op[3]),
          'Invalid linked owned data descriptor definition')
        continue
      }
      if (ownedOwnKeys && tag === 'owned-delete-data') {
        assert(tuple(op, 3) && readyOwned.has(dest) && admittedKey(src), 'Invalid linked owned data deletion')
        continue
      }
      if (ownedSetters && tag === 'owned-set-effect') {
        assert(tuple(op, 2) && (dest?.[0] === 'owned-set' || ownedUpdates && dest?.[0] === 'owned-update-add'), 'Invalid linked owned Set effect')
        validateValue(dest, instruction)
        continue
      }
      if (ownedAccessors && (tag === 'owned-accessor-install' || ownedSetters && tag === 'owned-setter-install')) {
        const prior = m.steps[instruction - 1], slot = JSON.stringify([dest, src, tag])
        assert(tuple(op, 4) && readyOwned.has(dest) && prior?.[1] === dest &&
          (prior[0] === 'owned-record-prototype' || prior[0] === 'owned-record-def' && prior[2] === 'empty' ||
            prior[0] === 'owned-accessor-install' || ownedSetters && prior[0] === 'owned-setter-install') && ownedRecordKey(src) && !accessorSlots.has(slot) &&
          (tag === 'owned-accessor-install' ? validOwnedGetter(op[3]) : validOwnedSetter(op[3])), 'Invalid linked owned accessor installation')
        accessorSlots.add(slot)
        continue
      }
      if (ownedMethods && tag === 'owned-method-install') {
        const target = op[3]
        assert(tuple(op, 4) && readyOwned.has(dest) && admittedKey(src) && (!ownedSymbolBinding(src) || symbols.get(ownedSymbolBinding(src)) === 'symbol') && readyOwned.has(target) &&
          cells.get(target).ownedCallable, 'Invalid linked owned method installation')
        methodSlots.install(dest, src, cells.get(target).ownedArity)
        continue
      }
      if (ownedMethods && tag === 'owned-method-extract') {
        const arity = slotArity(src, op[3])
        assert(!initialization.has(dest) && admittedKey(op[3]) && arity, 'Invalid linked owned method extraction')
        cells.get(dest).ownedCallable = true
        cells.get(dest).ownedArity = arity
        initialization.add(dest)
        readyOwned.add(dest)
        continue
      }
      if (ownedAliases && tag === 'owned-record-alias') {
        assert(!initialization.has(dest) && own.has(src) && readyOwned.has(src), 'Invalid linked owned alias source')
        initialization.add(dest)
        if (readyArrays.has(src)) readyArrays.add(dest)
        cells.get(dest).ownedCallable = cells.get(src).ownedCallable
        cells.get(dest).ownedArity = cells.get(src).ownedArity
        if (cells.get(src).ownedDefaults) cells.get(dest).ownedDefaults = true
        if (ownedPrototypes) methodSlots.alias(dest, src)
        readyOwned.add(dest)
        continue
      }
      if (ownedRecords && tag === 'owned-record-iife') {
        assert(tuple(op, 4) && own.has(dest) && cells.get(dest).ownedRecord &&
          (src === 'existing' && readyOwned.has(dest) || src === 'ensure' &&
            (['callable', 'ordinary'].includes(cells.get(dest).ownedRecord) || cells.get(dest).ownedRecord === 'var' && initialization.has(dest))) && validOwnedProgram(op[3], ownedNested),
        'Invalid linked owned lexical record call')
        readyOwned.add(dest)
        continue
      }
      if(tag==='deferred-import-catch-bound'){
        assert(intrinsicDynamic&&!initialization.has(dest),'Duplicate linked import-result binding')
        initialization.add(dest)
        continue
      }
      if(tag==='module-source-error'){
        assert(intrinsicDynamic&&!intrinsicDynamicDag&&tuple(op,2)&&typeof dest==='string'&&/^[A-Za-z0-9 ]{1,48}$/.test(dest)&&
          pausedModules.has(url)&&!intrinsicErrorOwners.has(url),'Invalid linked module evaluation error')
        intrinsicErrorOwners.add(url)
        continue
      }
      if (tag === 'deferred-import' || tag === 'deferred-import-catch' || tag === 'deferred-import-join') continue // Validated in full before evaluation.
      if (tag === 'hoist-default-callable' || tag === 'eval-default-callable') {
        assert(defaultCallable && own.has(dest) && cells.get(dest).callable === tag && !initialization.has(dest),
          'Invalid linked default callable initialization')
        assert(!usesUnshadowedUndefined(src) || !declared.has('undefined') && !(namespaceJson?.aliases(url) ?? []).includes('undefined'),
          'Expected linked unshadowed undefined identifier')
        if (src?.[0] === 'factory-call') {
          assert(own.has(src[1]) && cells.get(src[1]).factory === 'factory-create' && initialization.has(src[1]),
            'Expected previously initialized owned linked factory')
        } else if (ordinaryCallees(src).length) {
          const depths = ordinaryCallSites(src).map(([id, arity, tuple, missingFirst, nullableArg, resultType, restCall, explicitSecond]) => own.has(id) && initialization.has(id) &&
            ordinarySiteMatches(cells.get(id), arity, tuple, missingFirst, nullableArg, resultType, restCall, explicitSecond) ? cells.get(id).ordinaryDepth : null)
          const depth = ordinaryCallDepth(src, depths)
          const budget = ordinaryCallBudget(src, ordinaryCallees(src).map(id => cells.get(id)?.ordinaryBudget))
          assert(depth && budget, 'Expected previously initialized linked ordinary callee within depth 4')
          Object.assign(cells.get(dest), { ordinaryDepth: depth, ordinaryBudget: budget })
        } else if (isBoundedOrdinaryLeaf(src) || isBoundedExpressionBody(src)) {
          Object.assign(cells.get(dest), { ordinaryDepth: ordinaryCallDepth(src), ordinaryBudget: ordinaryCallBudget(src) })
        } else if (src?.[0] === 'closure-choice') {
          const [_, selector, , ...arms] = src
          assert(own.has(selector) && !cells.get(selector).mutable && initialization.has(selector) &&
            m.steps.some(([tag, id, operand]) => tag === 'init' && id === selector && operand?.[0] === 'number') &&
            arms.every(id => own.has(id) && initialization.has(id) && !cells.get(id).asyncClosure &&
              cells.get(id).literal?.[0] === 'factory-call'), 'Expected owned initialized scalar and linked synchronous closures')
        } else if (src?.[0] === 'capture') {
          const captured = cells.get(src[1])
          assert(!captured.mutable && !captured.callable && m.steps.some(([tag, key, operand]) =>
            tag === 'init' && key === src[1] && operand?.[0] === 'number'), 'Expected owned immutable linked scalar capture')
        }
        initialization.add(dest)
      } else if (tag === 'write-default-callable') {
        const cell = cells.get(dest)
        assert(defaultCallable && tuple(op, 3) && own.has(dest) && cell.mutable &&
          cell.callable === 'hoist-default-callable' && Number.isInteger(src) && src >= 0 && src <= 9999,
        'Invalid defining-module callable write')
      } else if (tag === 'pending-group-open' || tag === 'pending-group-await') {
        assert(pendingGroups && (tag === 'pending-group-open' || ++pauses <= 2), 'Invalid linked pending group instruction')
        if (tag === 'pending-group-await') pausedModules.add(url)
      } else if (tag === 'promise-pending-bounded-await') {
        const spec = pendingAggregateSpec(op)
        assert(spec && (pendingBounded ? ++pauses === 1 : pendingSequence && spec.count === 2 && ++pauses <= 2),
          'Invalid linked bounded pending aggregate await')
        if (pendingSequence) pendingSites.push({ ...spec, owner: url, occurrence: pendingSites.length + 1 })
        else { pendingCount = spec.count; pendingPlan = { ...spec, owner: url, occurrence: 1 } }
        pausedModules.add(url)
      } else if (tag === 'promise-pending-race-await' || tag === 'promise-pending-any-await' || tag === 'promise-pending-all-await' || tag === 'promise-pending-all-settled-await') {
        assert((tag === 'promise-pending-all-settled-await' ? pendingAllSettled : tag === 'promise-pending-all-await' ? pendingAll : tag === 'promise-pending-any-await' ? pendingAny : pendingRace) && tuple(op, 1) && ++pauses === 1, 'Invalid linked pending race await')
        pausedModules.add(url)
      } else if (tag === 'promise-all-await' || tag === 'promise-race-await' || tag === 'promise-all-settled-await' || tag === 'promise-any-await') {
        assert((tag === 'promise-any-await' ? intrinsicAny : tag === 'promise-all-settled-await' ? intrinsicAllSettled : tag === 'promise-race-await' ? intrinsicRace : intrinsicAll) && tuple(op, 2) && isTwoSettledScalarInputs(dest, tag === 'promise-all-settled-await' || tag === 'promise-any-await') && ++pauses === 1, 'Invalid linked intrinsic all await')
        pausedModules.add(url)
      } else if (tag === 'promise-finally-await') {
        assert(intrinsicFinally && tuple(op, 4) && typeof dest === 'boolean' &&
          Number.isInteger(src) && src >= 0 && src <= 9999 && isScalarFinalizer(op[3]) && ++pauses === 1,
        'Invalid linked intrinsic finally await')
        pausedModules.add(url)
      } else if (tag === 'promise-chain-await') {
        assert(tuple(op, 4) && typeof dest === 'boolean' && Number.isInteger(src) && src >= 0 && src <= 9999 &&
          (intrinsicDynamicDag ? (isBoundedScalarChain(op[3]) || deferredCondensation && isAdoptingScalarChain(op[3], true)) : intrinsicSiblings ? (isBoundedScalarChain(op[3]) || isAdoptingScalarChain(op[3], true)) : intrinsicChain ? isTwoStageScalarChain(op[3]) : boundedChain ? isBoundedScalarChain(op[3]) : adopting && isAdoptingScalarChain(op[3], adoptingOutcome)) && ++pauses <= (intrinsicSiblings || intrinsicDynamicDag ? 2 : 1),
        'Invalid linked intrinsic chain await')
        pausedModules.add(url)
      } else if (tag === 'promise-branch-await') {
        assert(intrinsicBranch && tuple(op, 5) && typeof dest === 'boolean' &&
          Number.isInteger(src) && src >= 0 && src <= 9999 && isScalarReaction(op[3]) &&
          isScalarReaction(op[4]) && ++pauses === 1, 'Invalid linked intrinsic branch await')
        pausedModules.add(url)
      } else if (tag === 'promise-then-await') {
        assert(intrinsicThen && tuple(op, 4) && typeof dest === 'boolean' &&
          [src, op[3]].every((x) => Number.isInteger(x) && x >= 0 && x <= 9999) && ++pauses === 1,
        'Invalid linked intrinsic then await')
        pausedModules.add(url)
      } else if(tag==='promise-computed-aggregate-bind'){
        assert(computedAggregate&&tuple(op,5)&&own.has(dest)&&!initialization.has(dest)&&
          validComputedAggregateProgram(op[4],src,op[3])&&++pauses<=2,'Invalid linked computed aggregate binding')
        initialization.add(dest)
        pausedModules.add(url)
      } else if(tag==='promise-computed-all-bind'){
        assert(computedAll&&tuple(op,4)&&own.has(dest)&&!initialization.has(dest)&&validComputedAll(src)&&[0,1].includes(op[3])&&++pauses<=2,
          'Invalid linked computed Promise.all binding')
        initialization.add(dest)
        pausedModules.add(url)
      } else if(tag==='promise-owned-thenable-await'){
        assert(ownedThenable&&tuple(op,3)&&own.has(dest)&&!initialization.has(dest)&&validOwnedThenable(src,ownedThenProperty,ownedNestedThenable)&&(!ownedThenProperty||ownedThenableKind(src)!=='method')&&++pauses<=2,
          'Invalid linked owned thenable binding')
        initialization.add(dest)
        pausedModules.add(url)
      } else if (tag === 'promise-bind-await' || tag === 'promise-bind-chain-await' || tag === 'promise-bind-projection-await') {
        const projection = tag === 'promise-bind-projection-await'
        const scoped = projection ? intrinsicBindProjection && tuple(op, 5) &&
          bindingProjectionMode(op[3], op[4], intrinsicBindStatus) : tag === 'promise-bind-chain-await' ? tuple(op, 6) &&
          (intrinsicBindAdoption ? isAdoptingScalarChain(op[5], true) : intrinsicBindChain && isBoundedScalarChain(op[5])) : intrinsicBind && tuple(op, 5)
        assert(scoped && own.has(src) && cells.get(src).mutable &&
          (projection || typeof op[3] === 'boolean' && (intrinsicBindNull ? op[4] === null : Number.isInteger(op[4]) && op[4] >= 0 && op[4] <= 9999)) && ++pauses === 1,
        'Invalid linked intrinsic awaited binding')
        if (dest === 'init') {
          assert(!initialization.has(src) && m.exports.some(([, cell]) => cell === src), 'Invalid linked awaited initialization')
          initialization.add(src)
        } else assert(dest === 'write' && initialization.has(src), 'Awaited assignment requires prior initialization')
        pausedModules.add(url)
      } else if (tag === 'promise-await') {
        assert((cursorResume || ownedResume || intrinsicComposition || intrinsicPromise || intrinsicDynamic && !intrinsicDynamicDag && dest===true) && tuple(op, 3) && typeof dest === 'boolean' &&
          Number.isInteger(src) && src >= 0 && src <= 9999 && ++pauses <= (ownedResume||1), 'Invalid linked intrinsic promise await')
        pausedModules.add(url)
      } else if (tag === 'async-closure-write') {
        assert(namespaceGraph && (cells.get(src)?.parameterizedClosure ? tuple(op, 4) && closureNumber(op[3]) : tuple(op, 3)) &&
          own.has(dest) && own.has(src) && initialization.has(dest) &&
          initialization.has(src) && cells.get(dest).mutable && !cells.get(dest).callable && cells.get(src).asyncClosure &&
          ++pauses <= 2, 'Invalid owned linked awaited closure assignment')
        pausedModules.add(url)
      } else if (tag === 'pause') {
        assert(!intrinsicDynamic && !intrinsicSiblings && !intrinsicPromise && !intrinsicBind && !intrinsicBindChain && !intrinsicBindAdoption && !intrinsicBindProjection && !intrinsicThen && !intrinsicBranch && !intrinsicChain && !boundedChain && !adopting && !intrinsicFinally && !intrinsicAll && !intrinsicRace && !intrinsicAllSettled && !intrinsicAny && !pendingRace && !pendingAny && !pendingAll && !pendingAllSettled && !pendingBounded && !pendingSequence && !pendingGroups && tuple(op, 2) && (dest === 0 || dest === 1) && ++pauses <= 8, 'Linked v1 supports at most eight fixture awaits')
        pausedModules.add(url)
      }
      else if (tag === 'observe') {
        assert(tuple(op, 2), 'Invalid observe')
        if (!namespaceGraph && dest?.[0] === 'call-namespace-default') {
          assert(namespaceCallable && tuple(dest, 2) && Array.isArray(dest[1]) && dest[1].length >= 2 &&
            cells.get(namespaceRoute(url, dest[1]))?.callable, 'Expected linked bounded callable through namespace')
          namespaceCalls++
        } else if (!namespaceGraph && dest?.[0] === 'call-default') {
          const id = dest[1], cell = cells.get(id)
          assert(defaultCallable && tuple(dest, 2) && visible.has(id) && cell?.callable &&
            (own.has(id) ? id !== url + ':default' && cell.callable === 'hoist-default-callable' :
              m.aliases.some(([, target]) => target === id)), 'Expected linked local declaration or imported default callable')
        } else if (dest?.[0] === 'json-host-scalar') {
          assert(jsonHost && tuple(dest, 2), 'Invalid linked JSON host operand')
        } else if (['import-meta-url', 'import-meta-same'].includes(dest?.[0])) {
          assert(logicalMeta && tuple(dest, 1), 'Invalid linked import.meta observation')
        } else validateValue(dest, instruction)
      } else {
        assert(tuple(op, 3) && own.has(dest) && !cells.get(dest).callable && !cells.get(dest).ownedRecord && !cells.get(dest).importIdentity, 'Write outside defining module')
        if (tag === 'init') {
          assert(!initialization.has(dest), 'Duplicate linked initialization')
          initialization.add(dest)
        } else assert(tag === 'write' && cells.get(dest).mutable, 'Unsupported linked instruction')
        validateValue(src, instruction)
      }
    }
    if(ownedQueuedAsync)assert(asyncDirect.complete(),'Missing required queued async generator controls')
    assert(initialization.size === own.size, 'Missing linked initialization')
  }
  let delayedOwner
  if (asyncOpenDag || asyncOpenDependent) {
    const others = [...pausedModules].filter((url) => url !== openAwaitOwner)
    if (asyncOpenDependent) {
      assert(others.length === 2, 'Expected two outer await owners')
      const [a, b] = others
      assert(lineage(a).has(b) !== lineage(b).has(a), 'Expected one outer await dependency')
      delayedOwner = lineage(a).has(b) ? { owner: a, after: b } : { owner: b, after: a }
    }
    assert(pauses >= 2 && pauses <= 3 && imports === 0 && pausedModules.size === pauses &&
      pausedModules.has(openAwaitOwner) && !ring.has(envelope.entry) &&
      others.every((url) => url !== envelope.entry && url !== openLeaf &&
        ![...lineage(url)].some((dep) => ring.has(dep) || (dep !== url && pausedModules.has(dep) && !(delayedOwner?.owner === url && delayedOwner.after === dep)))),
    'Async open SCC DAG needs independent bounded await owners')
  } else if (asyncOpenSibling) {
    const other = [...pausedModules].find((url) => url !== openAwaitOwner)
    assert(pauses === 2 && imports === 0 && pausedModules.size === 2 && pausedModules.has(openAwaitOwner) &&
      other && !ring.has(other) && other !== openLeaf && modules.get(other).m.requests.length === 0 &&
      modules.get(envelope.entry).m.requests.includes(other) && !ring.has(envelope.entry),
    'Async open SCC requires its DFS-tail await and one independently awaiting entry sibling')
  } else if (asyncOpenTwo) assert(pauses === 2 && imports === 0 && root !== openAwaitOwner &&
    pausedModules.size === 2 && pausedModules.has(openAwaitOwner) && pausedModules.has(root),
    'Async open SCC requires two awaits owned by the distinct DFS tail and root')
  else if (asyncOpen) assert(pauses === 1 && imports === 0 && pausedModules.has(openAwaitOwner),
    'Async open SCC requires one await owned by the final DFS member')
  if (namespaceCallable) assert(namespaceCalls > 0, 'Expected actual linked namespace callable composition')
  const asyncClosureSites = [...modules].flatMap(([owner, { m }]) => m.steps.flatMap(([tag, output, closure]) =>
    tag === 'async-closure-write' ? [{ owner, closure, output, occurrence: 1 }] : []))
  const parallelAsyncClosures = asyncClosureSites.length === 2
  for (const { closure } of asyncClosureSites) {
    const cell = cells.get(closure), factory = cells.get(cell.literal[1]), graph = closureContinuationGraph(factory.literal[2])
    assert(graph && (cell.stagedClosure ? graph.family !== 'direct-closure' : graph.family === 'direct-closure'),
      'Invalid normalized async invocation graph')
    cell.continuationGraph = graph
  }
  const scalarReplyOwners = new Set(asyncClosureSites.filter(({ closure }) => cells.get(closure).replyClosure).map(({ owner }) => owner))
  const stagedSites = asyncClosureSites.filter(({ closure }) => cells.get(closure).stagedClosure)
  const stagedDelta = stagedSites.length ? structuredClone(cells.get(cells.get(stagedSites[0].closure).literal[1]).literal[2]) : null
  const iterationCallable = stagedDelta?.[0] === 'iteration-retained-call'
  const iterationPair = ['iteration-pair-call', 'iteration-batch-call', 'iteration-shared-call'].includes(stagedDelta?.[0])
  const retainedCallable = iterationPair || iterationCallable || stagedDelta?.[0] === 'retained-reply-call'
  const nestedHandlers = ['nested-handler-program', 'nested-finally-program'].includes(stagedDelta?.[0])
  const nestedFinally = stagedDelta?.[0] === 'nested-finally-program'
  const handledFinally = nestedHandlers || stagedDelta?.[0] === 'catch-finally-program'
  const catcher = handledFinally || stagedDelta?.[0] === 'catch-return-program'
  const cleanupReturn = stagedDelta?.[0] === 'return-cleanup-program'
  const cleanup = cleanupReturn || stagedDelta?.[0] === 'cleanup-local-program'
  const loopFinally = stagedDelta?.[0] === 'loop-finally-program'
  const loop = loopFinally || stagedDelta?.[0] === 'loop-local-program' ? stagedDelta[6][1] : null
  const joins = stagedDelta?.[0] === 'join-branch-local-program'
  const branch = joins || stagedDelta?.[0] === 'branch-local-program'
  const continuation = stagedDelta ? closureContinuationGraph(stagedDelta) : null
  const controlGraph = continuation?.family === 'local-control' ? continuation : null
  const stagedClosure = stagedSites.length ? {
    ...stagedSites[0], ...(continuation ? { continuation } : {}), ...(controlGraph ? { controlGraph, delta: stagedDelta } : {}), stages: loopFinally || iterationPair ? continuation.budget : loop ?? (handledFinally ? 3 : cleanup || catcher || retainedCallable ? 2 : joins ? 3 : branch ? 2 : closureStageBindings(stagedDelta).length + 1),
    ...(joins ? { joins, sites: true } : {}),
    ...(retainedCallable ? { retainedCallable, iterationCallable, iterationPair, sites: true, delta: stagedDelta } : {}),
    ...(catcher ? { catcher, handledFinally, nestedHandlers, nestedFinally, sites: true, delta: stagedDelta } : {}),
    ...(cleanup ? { cleanup, cleanupReturn, sites: true, delta: stagedDelta,
      sourceThrows: cleanupReturn && (stagedDelta[4][1][0] === 'throw' || stagedDelta[6][0] === 'finally-throw') } : {}),
    ...(loop ? { loop, sites: true, delta: stagedDelta, loopFinally, controlled: stagedDelta[6].length === 4 } : {}),
    ...(branch ? { branch: stagedDelta, argument: modules.get(stagedSites[0].owner).m.steps
      .find(([tag]) => tag === 'async-closure-write')[3] } : {}),
  } : null
  assert(!stagedClosure || asyncClosureSites.length === 1 && lineage(envelope.entry).has(stagedClosure.owner),
    'Sequential closure requires one reachable owned invocation')
  assert(!scalarReplyOwners.size || parallelAsyncClosures || stagedClosure, 'Scalar fixture reply requires an independently owned async closure pair')
  if (asyncClosureSites.length) {
    assert(pauses === asyncClosureSites.length && (!parallelAsyncClosures ||
      new Set(asyncClosureSites.map(({ owner }) => owner)).size === 2 && asyncClosureSites.every(({ closure }) => {
        const factory = cells.get(closure).literal[1]
        return cells.get(factory).literal[3] === 1
      })), 'Async closures require distinct module owners and two externally settled fixture markers')
  }
  let namespaceConsumers, namespaceAwaitOwners, namespaceAwaitDependency
  if (namespaceAsync) {
    // This descriptor is evidence of a linked read route, not authority or
    // a guarantee the consumer ran. Release order remains scheduler-owned.
    const consumers = new Map(), rootScope = lineage(envelope.entry)
    for (const [consumer, cell] of namespaceReads) {
      const producer = cell.split(':')[0]
      if (!rootScope.has(consumer) || consumer === producer || !pausedModules.has(producer) || !cells.get(cell).mutable) continue
      const steps = modules.get(producer).m.steps
      const pause = steps.findIndex(([tag]) => tag === 'pause' || tag === 'async-closure-write')
      if (!(steps[pause]?.[0] === 'async-closure-write' && steps[pause][1] === cell) && !steps.slice(pause + 1).some(([tag, target]) => (tag === 'write' || namespaceGraph && tag === 'write-default-callable') && target === cell)) continue
      consumers.set(consumer + ':' + cell, { consumer, producer, cell })
    }
    namespaceConsumers = [...consumers].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, edge]) => edge)
    if (namespaceGraph && pauses === 2) {
      const owners = [...pausedModules].sort()
      assert(!root && !imports && owners.length === 2 && owners.every((owner) =>
        rootScope.has(owner) && namespaceConsumers.some(({ producer }) => producer === owner)),
      'Expected two reachable namespace await owners with downstream live reads')
      const [first, second] = owners
      if (lineage(first).has(second)) namespaceAwaitDependency = { owner: first, after: second }
      else if (lineage(second).has(first)) namespaceAwaitDependency = { owner: second, after: first }
      assert(!parallelAsyncClosures || !namespaceAwaitDependency,
        'Parallel async closures require independent owners')
      namespaceAwaitOwners = owners
    } else assert(!root && !imports && (namespaceGraph && pauses === 0 || pauses === 1 && namespaceConsumers.length),
      'Expected one owned async producer with a downstream live namespace read after its write')
    if (stagedClosure) namespaceAwaitOwners = [stagedClosure.owner]
  } else if (defaultCallable || namespaceExports) assert(pauses === 0 && imports === 0, 'Static namespace/callable profile is synchronous')
  if (syncOpen) assert(pauses === 0 && imports === 0, 'Open SCC profile requires synchronous evaluation')
  let awaitPlan = null
  let chordTopology = computedAggregate ? 'computed-aggregate-static-dependencies' : computedAll ? 'computed-all-static-dependencies' : ownedThenable ? 'owned-thenable-static-dependencies' : intrinsicCondensation ? 'bounded-closed-pair-condensation' : intrinsicDependencyDag ? 'bounded-intrinsic-static-dependencies' : intrinsicSiblings ? 'two-ready-intrinsic-sibling-owners' : asyncOpenDependent ? 'bounded-open-scc-and-dependent-dag' : asyncOpenDag ? 'bounded-open-scc-and-independent-dag' : asyncOpenSibling ? 'bounded-open-tail-and-sibling-scc' : asyncOpenTwo ? 'bounded-open-serial-tail-root-scc' : asyncOpen ? 'bounded-open-leaf-await-scc' : sequential ? 'bounded-closed-scc-single-await-owner' : intrinsicBindProjection ? 'bounded-closed-scc-intrinsic-bind-projection' : intrinsicBindAdoption ? 'bounded-closed-scc-intrinsic-bind-adoption' : intrinsicBindChain ? 'bounded-closed-scc-intrinsic-bind-chain' : intrinsicBind ? 'bounded-closed-scc-intrinsic-bind' : pendingGroups ? 'bounded-closed-scc-fixture-pending-groups' : pendingSequence ? 'bounded-closed-scc-fixture-pending-sequence' : pendingBounded ? 'bounded-closed-scc-fixture-pending-aggregate' : pendingAllSettled ? 'bounded-closed-scc-fixture-pending-all-settled' : pendingAll ? 'bounded-closed-scc-fixture-pending-all' : pendingAny ? 'bounded-closed-scc-fixture-pending-any' : pendingRace ? 'bounded-closed-scc-fixture-pending-race' : intrinsicAny ? 'bounded-closed-scc-intrinsic-any' : intrinsicAllSettled ? 'bounded-closed-scc-intrinsic-all-settled' : intrinsicRace ? 'bounded-closed-scc-intrinsic-race' : intrinsicAll ? 'bounded-closed-scc-intrinsic-all' : intrinsicFinally ? 'bounded-closed-scc-intrinsic-finally' : adopting ? 'bounded-closed-scc-intrinsic-adoption' : boundedChain ? 'bounded-closed-scc-intrinsic-bounded-chain' : intrinsicChain ? 'bounded-closed-scc-intrinsic-chain' : intrinsicBranch ? 'bounded-closed-scc-intrinsic-branch' : intrinsicThen ? 'bounded-closed-scc-intrinsic-then' : intrinsicPromise ? 'bounded-closed-scc-intrinsic-promise' : structural ? 'bounded-closed-scc' : figureEight ? 'figure-eight' : twoChords ? 'spanning-cycle-two-chords' : chord ? 'single-tla' : null
  const intrinsicReadiness = intrinsicDependencyDag ? describeIntrinsicDependencyGraph(envelope.entry, envelope.modules, { closedPair: intrinsicCondensation, ownedThenable, ownedThenProperty, ownedNestedThenable, computedAll, computedAggregate }) : undefined
  if (intrinsicSiblings) assert((intrinsicCondensation ? root && intrinsicReadiness?.component.cycleRoot === root : !root) && !imports && pauses === 2 && pausedModules.size === 2 &&
    (intrinsicDependencyDag ? intrinsicReadiness : intrinsicSiblingTopology(envelope.entry, envelope.modules, competingSiblings)) && envelope.modules.every(m => m.steps.length <= 16 &&
      m.aliases.every(([local]) => local !== 'undefined') && m.namespaces.every(([local]) => local !== 'undefined') &&
      m.cells.every(([cell]) => !cell.endsWith(':undefined'))), intrinsicCondensation ? 'Invalid linked intrinsic condensation topology' : intrinsicDependencyDag ? 'Invalid linked intrinsic dependency DAG topology' : 'Invalid linked intrinsic sibling DAG topology')
  if (chord) assert(root && [...modules.values()].every(({ m }) => m.steps.length <= 16), 'Expected reachable bounded chord SCC')
  if (openParallel) {
    // Re-derive ready owners from an inert run using the same traversal.
    // The artifact has no host delivery order or authority.
    const topology = createSccTransitionStepper(envelope.entry, [...modules].map(([id, { m }]) => ({
      id, requests: m.requests, body: pausedModules.has(id) ? [['await', true]] : [],
    })), undefined, true, true, asyncOpenDag || asyncOpenDependent ? 3 : 2)
    topology.step()
    const initiallyReady = topology.snapshot().queue.map(({ url }) => url)
    assert(initiallyReady.length === pauses - (delayedOwner ? 1 : 0) &&
      initiallyReady.every((id) => pausedModules.has(id) && delayedOwner?.owner !== id),
      'Async open SCC requires two initially pending bodies')
    awaitPlan = { owners: [...pausedModules].sort().map((module) => ({ module, occurrences: 1 })),
      initiallyReady, resuspends: false, ...(delayedOwner ? { delayedOwner } : {}) }
  }
  if (root && !syncOpen && !defaultCallable && !namespaceExports && !openParallel && !intrinsicCondensation && !deferredCondensation) {
    const required = asyncOpenTwo || two || structuralTwo || sequential || unifiedTwo || pendingSequence || pendingGroups ? 2 : 1
    assert(!imports && pauses === required && (unifiedTwo ? pausedModules.size >= 1 && pausedModules.size <= 2 : pausedModules.size === (sequential || pendingSequence || pendingGroups ? 1 : required)) &&
      [...pausedModules].every((url) => ring.has(url)), 'Linked SCC await profile mismatch')
    if (structuralTwo || unifiedTwo) {
      // This structural probe has no module bodies, cells or effects. It
      // runs just the source-order DFS start job with inert await markers
      // to derive which TLA bodies can start before settlement.
      const topology = createSccTransitionStepper(envelope.entry, [...modules].map(([id, { m }]) => ({
        id, requests: m.requests, body: pausedModules.has(id) ? [['await', true]] : [],
      })), undefined, true)
      topology.step()
      const initiallyReady = topology.snapshot().queue.map(({ url }) => url)
      assert(initiallyReady.length >= 1 && initiallyReady.length <= pausedModules.size, 'Closed SCC requires reachable await jobs')
      const resuspends = pausedModules.size === 1
      chordTopology = resuspends ? 'bounded-closed-scc-single-await-owner' :
        initiallyReady.length === 1 ? 'bounded-closed-scc-serial' : 'bounded-closed-scc-parallel'
      if (unifiedTwo) awaitPlan = {
        owners: [...pausedModules].sort().map((module) => ({
          module, occurrences: modules.get(module).m.steps.filter(([op]) => op === 'pause').length,
        })),
        initiallyReady,
        resuspends,
      }
    }
    if (two) {
      // Compute topology from the original source-order request walk, not
      // from the sender descriptor or the queue's scheduled dependencies.
      const visited = new Set(), active = new Set(), ancestors = new Set()
      let nested = false
      function walk(url) {
        if (visited.has(url)) return
        visited.add(url)
        const waits = pausedModules.has(url)
        if (waits && active.size) nested = true
        if (waits && parallel) assert(modules.get(url).m.requests.every((dep) => ancestors.has(dep)),
          'Parallel chord await modules must request only active DFS ancestors')
        ancestors.add(url)
        if (waits) active.add(url)
        for (const dep of modules.get(url).m.requests) walk(dep)
        if (waits) active.delete(url)
        ancestors.delete(url)
      }
      walk(envelope.entry)
      chordTopology = nested ? 'serial-dfs-ancestry' : 'parallel-dfs-branches'
      assert(parallel ? !nested : nested, parallel ? 'Parallel chord awaits require separate DFS branches' : 'Two chord awaits require one DFS ancestry chain')
    }
  }
  if (intrinsicDynamic) {
    if(eagerDeferredIntrinsic)deferredIntrinsicDag=describeEagerDeferredIntrinsicDag(envelope.entry,intrinsicRequests,envelope.modules)
    else if(sharedIntrinsicDag)deferredIntrinsicDag=describeSharedDeferredIntrinsicDag(envelope.entry,intrinsicRequests,envelope.modules)
    else if(intrinsicDynamicDag)deferredIntrinsicDag=describeDeferredIntrinsicDag(envelope.entry,joinTarget,importOwners,envelope.modules,{closedPair:deferredCondensation})
    assert(imports===(eagerDeferredIntrinsic?2:3) && [...modules.values()].every(({m})=>!m.namespaces.length) &&
      (intrinsicDynamicDag ? pauses===2&&deferredIntrinsicDag&&
        deferredIntrinsicDag.owners.every(owner=>pausedModules.has(owner)) &&
        (!deferredCondensation || deferredIntrinsicDag.component?.cycleRoot===root) :
        pauses===1&&validIntrinsicImportJoin(envelope.entry,joinTarget,importOwners,pausedModules,(from,to)=>lineage(from).has(to))),
      'Expected two independent and one late importer of one intrinsically awaited bundle target')
  } else if (branchImports) {
    const owners = [...importOwners]
    assert(owners.length === 2 && imports === 2 && pauses === 1 && pausedModules.has(joinTarget) &&
      owners.every((owner) => lineage(envelope.entry).has(owner) && owner !== joinTarget &&
        !owners.some((other) => other !== owner && lineage(owner).has(other))),
      'Expected two independent reachable importers of one pending target')
  }
  if (ownedAsyncGenerator) assert(modules.size===1 && [...modules.values()].every(({m})=>
    m.steps.filter(op=>op[0]==='owned-for-await').length===(ownedQueuedAsync?0:1) && m.steps.filter(op=>op[0]==='owned-async-pulse').length<=1),
    'Intrinsic async-generator profile requires one local consumer and one optional pulse chain')
  if (ownedRecords) assert(!root && !imports && pauses===(ownedResume||(loopAwaitInner||loopAwaitCatch?3:loopAwaitCleanup?2:intrinsicComposition||cursorResume||loopResume||resumableIterator?1:0)) && [...modules.values()].every(({ m }) =>
    m.namespaces.length === 0 && m.steps.every(([op]) => ((intrinsicComposition||ownedResume||cursorResume)&&op==='promise-await')||cursorResume&&cursorOps.includes(op)||loopResume&&loopOps.includes(op)||resumableIterator&&resumableIteratorOps.includes(op)||asyncIterator&&asyncIteratorOps.includes(op)||['owned-async-instance','owned-async-request','owned-async-await','owned-async-generator-def', 'owned-for-await', 'owned-async-pulse', 'owned-generator-instance', 'owned-generator-request', 'owned-generator-def', 'owned-iterator-def', 'owned-for-of', 'owned-array-bind', 'owned-array-def', 'owned-integrity', 'owned-define-data', 'owned-delete-data', 'owned-symbol-def', 'owned-symbol-alias', 'owned-derived-private-class-def', 'owned-derived-class-def', 'owned-private-class-def', 'owned-class-def', 'owned-class-construct', 'owned-set-effect', 'owned-setter-install', 'owned-accessor-install', 'owned-record-prototype', 'owned-method-install', 'owned-method-extract', 'owned-record-def', 'owned-record-alias', 'owned-record-iife', 'init', 'write', 'observe'].includes(op))),
    'Owned record module profile is synchronous and private')
  if (logicalMeta) assert(!root && !imports && !pauses, 'Logical import.meta requires a synchronous DAG')
  if (joinedImport) assert(joinTarget && imports === 2 && pauses === 1 && pausedModules.has(joinTarget),
    'Joined imports require one owned modeled await in the bundle target')
  if (caughtImport) assert(imports >= 2 && pauses === 0, 'Caught import requires at least two synchronous bundle loads')
  if (dynamicBlocked) {
    const [target] = deferredTargets
    assert(!root && imports === 1 && deferredTargets.size === 1 && pauses === 0 &&
      !lineage(envelope.entry).has(target) && lineage(target).has(envelope.entry),
    'Expected one awaited known bundle target with a static path back to the importer')
  }
  if (imports) {
    assert(pauses <= (intrinsicDynamicDag ? 2 : 1), 'Exceeded deferred bundle modeled await budget')
    for (const url of pausedModules) {
      assert((eagerDeferredIntrinsic||!lineage(envelope.entry).has(url)) && [...deferredTargets].some((target) => lineage(target).has(url)),
        'Modeled await must be in a deferred target dependency graph')
    }
    if (!dynamicBlocked) for (const { m } of modules.values()) {
      assert(!m.requests.includes(envelope.entry), 'Deferred profile forbids static dependencies on entry')
    }
  }
  return { modules, cells, ownedComposition, intrinsicReadiness, deferredIntrinsicDag, scope: lineage(envelope.entry), callableRoutes, asyncClosureSites, parallelAsyncClosures, scalarReplyOwners, stagedClosure,
    namespaceSuspendedLocalUsed: namespaceGraph && [...cells.values()].some((cell) => ['suspended-local-program', 'staged-local-program', 'branch-local-program', 'join-branch-local-program', 'loop-local-program', 'loop-finally-program', 'cleanup-local-program', 'return-cleanup-program', 'catch-return-program', 'catch-finally-program', 'nested-handler-program', 'nested-finally-program'].includes(cell.literal?.[2]?.[0])),
    namespaceLocalProgramUsed: namespaceGraph && [...cells.values()].some((cell) =>
      ['local-program', 'suspended-local-program', 'staged-local-program', 'branch-local-program', 'join-branch-local-program', 'loop-local-program', 'loop-finally-program', 'cleanup-local-program', 'return-cleanup-program', 'catch-return-program', 'catch-finally-program', 'nested-handler-program', 'nested-finally-program'].includes(cell.literal?.[2]?.[0])),
    namespaceConditionalUsed: namespaceGraph && [...cells.values()].some((cell) =>
      cell.factory === 'factory-create' && normalizeClosureDelta(cell.literal[2])?.conditional),
    namespaceExpressionUsed: namespaceGraph && [...cells.values()].some((cell) => cell.literal?.[2]?.[0] === 'numeric-expression'),
    namespaceClosureArgumentUsed: namespaceGraph && [...cells.values()].some((cell) => cell.parameterizedClosure),
    namespaceAsyncClosureUsed: namespaceGraph && [...cells.values()].some((cell) => cell.factory === 'factory-create' && cell.literal.length === 4),
    namespaceMutableFactoryUsed: namespaceGraph && [...cells.values()].some((cell) => cell.factory === 'factory-create' && cell.literal.length >= 3),
    namespaceOrdinaryRestSpreadUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryRestSpread(cell.literal)),
    namespaceOrdinaryLocalCaptureRecoveryUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryLocalCaptureRecovery(cell.literal)),
    namespaceOrdinaryLocalCaptureTdzUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryLocalCaptureTdz(cell.literal)),
    namespaceOrdinaryLocalFunctionLiveUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryLocalFunctionLive(cell.literal)),
    namespaceOrdinaryLocalFunctionHoistUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryLocalFunctionHoist(cell.literal)),
    namespaceOrdinaryDeclarationObservationUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryDeclarationObservation(cell.literal)),
    namespaceOrdinaryIterationCapturesUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryIterationCaptures(cell.literal)),
    namespaceOrdinaryNestedLabelsUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryNestedLabels(cell.literal)),
    namespaceOrdinaryLoopTargetsUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryLoopTargets(cell.literal)),
    namespaceOrdinaryForLabelUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryForLabel(cell.literal)),
    namespaceOrdinarySwitchLabelUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinarySwitchLabel(cell.literal)),
    namespaceOrdinarySwitchShadowUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinarySwitchShadow(cell.literal)),
    namespaceOrdinarySwitchScopeUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinarySwitchScope(cell.literal)),
    namespaceOrdinarySwitchTestsUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinarySwitchTests(cell.literal)),
    namespaceOrdinarySwitchUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinarySwitch(cell.literal)),
    namespaceOrdinaryDoWhileUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryDoWhile(cell.literal)),
    namespaceOrdinaryWhileUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryWhile(cell.literal)),
    namespaceOrdinaryLoopControlUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryLoopControl(cell.literal)),
    namespaceOrdinaryForUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryFor(cell.literal)),
    namespaceOrdinaryStrictTupleUsed: namespaceGraph && [...cells.values()].some(cell => cell.ordinaryStrictTuple),
    namespaceOrdinaryStrictArgumentsUsed: namespaceGraph && [...cells.values()].some(cell => usesStrictArguments(cell.literal)),
    namespaceOrdinaryRestIndexUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryRestIndex(cell.literal)),
    namespaceOrdinaryRestUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryRest(cell.literal)),
    namespaceOrdinaryBigIntUsed: namespaceGraph && [...cells.values()].some(cell => cell.ordinaryResult === 'bigint'),
    namespaceOrdinaryUndefinedUsed: namespaceGraph && [...cells.values()].some(cell => cell.ordinaryResult === 'undefined'),
    namespaceOrdinaryStringResultUsed: namespaceGraph && [...cells.values()].some(cell => cell.ordinaryResult === 'string'),
    namespaceOrdinaryTypedCallerUsed: namespaceGraph && [...cells.values()].some(cell => usesTypedOrdinaryConsumer(cell.literal)),
    namespaceOrdinaryScalarResultUsed: namespaceGraph && [...cells.values()].some(cell => cell.ordinaryResult && cell.ordinaryResult !== 'number'),
    namespaceOrdinaryNullableUsed: namespaceGraph && [...cells.values()].some(cell => cell.ordinaryNullable),
    namespaceOrdinaryParameterTdzUsed: namespaceGraph && [...cells.values()].some(cell => cell.ordinaryFirstDefault || usesParameterReferenceCatch(cell.literal)),
    namespaceOrdinaryDefaultUsed: namespaceGraph && [...cells.values()].some(cell => cell.ordinaryDefault),
    namespaceOrdinaryTupleUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryTuple(cell.literal)),
    namespaceOrdinaryRethrowUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryRethrow(cell.literal)),
    namespaceOrdinaryNormalFinallyUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryNormalFinally(cell.literal)),
    namespaceOrdinaryFinallyUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryFinally(cell.literal)),
    namespaceOrdinaryUnwindUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryFrameUnwind(cell.literal)),
    namespaceOrdinaryNumberCatchUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryNumberCatch(cell.literal)),
    namespaceOrdinaryConstCatchUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryConstCatch(cell.literal)),
    namespaceOrdinaryTdzCatchUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryTdzCatch(cell.literal)),
    namespaceOrdinaryShadowUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryShadow(cell.literal)),
    namespaceOrdinaryLocalWriteUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryLocalWrite(cell.literal)),
    namespaceOrdinaryLocalUsed: namespaceGraph && [...cells.values()].some(cell => usesOrdinaryLocalBinding(cell.literal)),
    namespaceOrdinaryExpressionUsed: namespaceGraph && [...cells.values()].some(cell => cell.factory === 'bounded-ordinary-expression'),
    namespaceOrdinaryChoiceUsed: namespaceGraph && [...cells.values()].some(cell => cell.factory === 'bounded-ordinary-choice'),
    namespaceOrdinaryPairUsed: namespaceGraph && [...cells.values()].some(cell => cell.factory === 'bounded-ordinary-pair'),
    namespaceOrdinaryDagUsed: namespaceGraph && [...cells.values()].some(cell => cell.ordinaryDepth > 2),
    namespaceCallObservationsUsed: namespaceGraph && [...cells.values()].some(cell => cell.factory === 'bounded-ordinary-leaf' && cell.literal.length === 3 || cell.factory === 'bounded-ordinary-caller' && cell.literal.length === 7 ||
      usesOrdinaryLocalFunctionHoist(cell.literal) && cell.literal[1][1] === 'function' && cell.literal[1][4] || usesOrdinaryLocalFunctionLive(cell.literal) && cell.literal[1][5] || usesOrdinaryLocalCaptureRecovery(cell.literal)),
    namespaceOrdinaryUsed: namespaceGraph && [...cells.values()].some(cell => isBoundedOrdinaryBody(cell.literal)),
    namespaceRecursionUsed: namespaceGraph && [...cells.values()].some(cell => cell.factory === 'bounded-recursion'),
    namespaceNestedReplyUsed: namespaceGraph && [...cells.values()].some(cell => cell.literal?.[0] === 'factory-create' && cell.literal?.[2]?.[0] === 'nested-reply-call'),
    namespaceClosureChoiceUsed: namespaceGraph && [...cells.values()].some((cell) => cell.literal?.[0] === 'closure-choice'),
    namespaceFactoryUsed: namespaceGraph && [...cells.values()].some((cell) => cell.factory),
    namespaceCaptureUsed: namespaceGraph && [...cells.values()].some((cell) => cell.literal?.[0] === 'capture'), namespaceCallableUsed: namespaceGraph && [...cells.values()].some((cell) => cell.callable), namespaceConsumers, namespaceAwaitOwners, namespaceAwaitDependency, namespaceKeysUsed, namespaceRoute, joinTarget, jsonHost, namespaceJson, imports, pauses, scheduled, chordTopology, awaitPlan, pendingPlan, pendingSites, pendingCount, pendingOwner: pendingGroups || pendingSequence || pendingBounded || pendingAllSettled || pendingAll || pendingAny || pendingRace ? [...pausedModules][0] : null, sccSize: ring.size, cycleRoot: new Map([...modules.keys()].map((url) => [url, ring.has(url) ? root : url])) }
}

export function requiredLinkedEnvelopeCapability(envelope) {
  const admission = admit(envelope)
  return capabilityFor(envelope.format, admission)
}

function capabilityFor(format, { imports, pauses, sccSize, namespaceJson, namespaceCallableUsed, namespaceCaptureUsed, namespaceFactoryUsed, namespaceMutableFactoryUsed, namespaceAsyncClosureUsed, parallelAsyncClosures, namespaceOrdinaryLocalCaptureRecoveryUsed, namespaceOrdinaryLocalCaptureTdzUsed, namespaceOrdinaryLocalFunctionLiveUsed, namespaceOrdinaryLocalFunctionHoistUsed, namespaceOrdinaryDeclarationObservationUsed, namespaceOrdinaryIterationCapturesUsed, namespaceOrdinaryNestedLabelsUsed, namespaceOrdinaryLoopTargetsUsed, namespaceOrdinaryForLabelUsed, namespaceOrdinarySwitchLabelUsed, namespaceOrdinarySwitchShadowUsed, namespaceOrdinarySwitchScopeUsed, namespaceOrdinarySwitchTestsUsed, namespaceOrdinarySwitchUsed, namespaceOrdinaryDoWhileUsed, namespaceOrdinaryWhileUsed, namespaceOrdinaryLoopControlUsed, namespaceOrdinaryForUsed, namespaceOrdinaryStrictTupleUsed, namespaceOrdinaryRestSpreadUsed, namespaceOrdinaryStrictArgumentsUsed, namespaceOrdinaryRestIndexUsed, namespaceOrdinaryRestUsed, namespaceOrdinaryBigIntUsed, namespaceOrdinaryUndefinedUsed, namespaceOrdinaryStringResultUsed, namespaceOrdinaryTypedCallerUsed, namespaceOrdinaryScalarResultUsed, namespaceOrdinaryNullableUsed, namespaceOrdinaryParameterTdzUsed, namespaceOrdinaryDefaultUsed, namespaceOrdinaryTupleUsed, namespaceOrdinaryRethrowUsed, namespaceOrdinaryNormalFinallyUsed, namespaceOrdinaryFinallyUsed, namespaceOrdinaryUnwindUsed, namespaceOrdinaryNumberCatchUsed, namespaceOrdinaryConstCatchUsed, namespaceOrdinaryTdzCatchUsed, namespaceOrdinaryShadowUsed, namespaceOrdinaryLocalWriteUsed, namespaceOrdinaryLocalUsed, namespaceOrdinaryExpressionUsed, namespaceOrdinaryChoiceUsed, namespaceOrdinaryPairUsed, namespaceOrdinaryDagUsed, namespaceCallObservationsUsed, namespaceOrdinaryUsed, namespaceRecursionUsed, namespaceNestedReplyUsed, namespaceClosureChoiceUsed, namespaceClosureArgumentUsed, scalarReplyOwners, namespaceExpressionUsed, namespaceConditionalUsed, namespaceLocalProgramUsed, namespaceSuspendedLocalUsed, stagedClosure }) {
  if (format === linkedNamespaceGraphFormat && (namespaceJson || namespaceCallableUsed)) {
    return format + (namespaceOrdinaryLocalCaptureRecoveryUsed ? '+bounded-local-capture-recovery' : '') + (namespaceOrdinaryLocalCaptureTdzUsed ? '+bounded-local-capture-tdz' : '') + (namespaceOrdinaryLocalFunctionLiveUsed ? '+bounded-local-function-live' : '') + (namespaceOrdinaryLocalFunctionHoistUsed ? '+bounded-local-function-hoist' : '') + (namespaceOrdinaryDeclarationObservationUsed ? '+bounded-declaration-observation' : '') + (namespaceOrdinaryIterationCapturesUsed ? '+bounded-iteration-captures' : '') + (namespaceOrdinaryNestedLabelsUsed ? '+bounded-nested-labels' : '') + (namespaceOrdinaryLoopTargetsUsed ? '+bounded-loop-targets' : '') + (namespaceOrdinaryForLabelUsed ? '+bounded-for-label' : '') + (namespaceOrdinarySwitchLabelUsed ? '+bounded-switch-label' : '') + (namespaceOrdinarySwitchShadowUsed ? '+bounded-switch-case-shadow' : '') + (namespaceOrdinarySwitchScopeUsed ? '+bounded-switch-case-scope' : '') + (namespaceOrdinarySwitchTestsUsed ? '+bounded-switch-tests' : '') + (namespaceOrdinarySwitchUsed ? '+bounded-ordinary-switch' : '') + (namespaceOrdinaryDoWhileUsed ? '+bounded-ordinary-do-while' : '') + (namespaceOrdinaryWhileUsed ? '+bounded-ordinary-while' : '') + (namespaceOrdinaryLoopControlUsed ? '+bounded-ordinary-loop-control' : '') + (namespaceOrdinaryForUsed ? '+bounded-ordinary-for' : '') + (namespaceOrdinaryStrictTupleUsed ? '+bounded-strict-default-arguments' : '') + (namespaceOrdinaryRestSpreadUsed ? '+bounded-rest-spread' : '') + (namespaceOrdinaryStrictArgumentsUsed ? '+bounded-strict-arguments' : '') + (namespaceOrdinaryRestIndexUsed ? '+bounded-rest-index' : '') + (namespaceOrdinaryRestUsed ? '+bounded-rest-count' : '') + (namespaceOrdinaryBigIntUsed ? '+bounded-bigint-result' : '') + (namespaceOrdinaryUndefinedUsed ? '+bounded-undefined-result' : '') + (namespaceOrdinaryStringResultUsed ? '+bounded-string-result' : '') + (namespaceOrdinaryTypedCallerUsed ? '+bounded-typed-call' : '') + (namespaceOrdinaryScalarResultUsed ? '+bounded-typed-result' : '') + (namespaceOrdinaryNullableUsed ? '+bounded-nullable-default' : '') + (namespaceOrdinaryParameterTdzUsed ? '+bounded-parameter-tdz' : '') + (namespaceOrdinaryDefaultUsed ? '+bounded-parameter-default' : '') + (namespaceOrdinaryTupleUsed ? '+bounded-tuple-call' : '') + (namespaceOrdinaryRethrowUsed ? '+bounded-source-rethrow' : '') + (namespaceOrdinaryNormalFinallyUsed ? '+bounded-normal-finally' : '') + (namespaceOrdinaryFinallyUsed ? '+bounded-sync-finally' : '') + (namespaceOrdinaryUnwindUsed ? '+bounded-call-unwind' : '') + (namespaceOrdinaryNumberCatchUsed ? '+bounded-caught-number' : '') + (namespaceOrdinaryConstCatchUsed ? '+bounded-caught-const-write' : '') + (namespaceOrdinaryTdzCatchUsed ? '+bounded-caught-tdz' : '') + (namespaceOrdinaryShadowUsed ? '+bounded-lexical-shadow' : '') + (namespaceOrdinaryLocalWriteUsed ? '+bounded-local-write' : '') + (namespaceOrdinaryLocalUsed ? '+bounded-lexical-binding' : '') + (namespaceOrdinaryExpressionUsed ? '+bounded-expression-tree' : '') + (namespaceOrdinaryChoiceUsed ? '+bounded-call-choice' : '') + (namespaceOrdinaryPairUsed ? '+bounded-paired-calls' : '') + (namespaceOrdinaryDagUsed ? '+bounded-ordinary-dag' : '') + (namespaceCallObservationsUsed ? '+call-observations' : '') + (namespaceOrdinaryUsed ? '+bounded-ordinary-call' : '') + (namespaceRecursionUsed ? '+bounded-recursion' : '') + (namespaceNestedReplyUsed ? '+nested-reply-call' : '') + (namespaceClosureChoiceUsed ? '+owned-closure-choice' : '') + (namespaceJson ? '+closed-json' : '') + (namespaceMutableFactoryUsed ? '+mutable-parameter-factory' + (pauses ? '+capture-checkpoint' : '') + (namespaceAsyncClosureUsed ? '+async-closure' + (parallelAsyncClosures ? '+parallel-owned' : '') + (namespaceClosureArgumentUsed ? '+scalar-call-frame' : '') + (scalarReplyOwners.size ? '+scalar-fixture-reply' : '') + (namespaceExpressionUsed ? '+numeric-expression' : '') + (namespaceConditionalUsed ? '+conditional-expression' : '') + (namespaceLocalProgramUsed ? '+scoped-local-program' : '') + (namespaceSuspendedLocalUsed ? '+retained-local' : '') + (stagedClosure ? '+sequential-closure' + (stagedClosure.catcher ? '+owned-catch' + (stagedClosure.nestedHandlers ? '+nested-handlers' + (stagedClosure.nestedFinally ? '+outer-finally' : '') : stagedClosure.handledFinally ? '+owned-finally-join' : '') : stagedClosure.cleanup ? '+owned-finally' + (stagedClosure.cleanupReturn ? '+pending-return' : '') + (stagedClosure.sourceThrows ? '+source-throw' : '') : stagedClosure.loop ? '+bounded-loop' + (stagedClosure.loopFinally ? '+loop-finally' + (stagedClosure.continuation.loopTarget !== undefined ? '+owned-loop-label' + (stagedClosure.continuation.outerLoop ? '+outer-loop-target' : '') : '') : stagedClosure.controlled ? '+loop-control' : '') : stagedClosure.retainedCallable ? stagedClosure.iterationPair ? stagedClosure.continuation.family === 'iteration-shared-call' ? '+owned-shared-iteration-cell' : stagedClosure.continuation.family === 'iteration-batch-call' ? '+owned-iteration-batch' : '+owned-iteration-pair' : stagedClosure.iterationCallable ? '+owned-iteration-callable' : '+retained-reply-call' : stagedClosure.joins ? '+site-join' : stagedClosure.stages > 2 ? '+three-stages' : '') + (stagedClosure.branch ? '+guarded-await' : '') : '') : '') : namespaceFactoryUsed ? '+parameter-factory' : namespaceCaptureUsed ? '+lexical-callable' : namespaceCallableUsed ? '+literal-callable' : '')
  }
  if (format === asyncFromSyncEnvelopeFormat || format === asyncIteratorEnvelopeFormat || format === resumableIteratorEnvelopeFormat || format === loopUnionCatchEnvelopeFormat || format === loopSymbolCatchEnvelopeFormat || format === loopRecordCatchEnvelopeFormat || format === loopGroundCatchEnvelopeFormat || format === loopSpecialCatchEnvelopeFormat || format === loopExactCatchEnvelopeFormat || format === loopMixedCatchEnvelopeFormat || format === loopOwnedErrorEnvelopeFormat || format === loopAwaitCatchFinallyEnvelopeFormat || format === loopCatchFinallyEnvelopeFormat || format === loopDoubleAwaitFinallyEnvelopeFormat || format === loopNestedFinallyEnvelopeFormat || format === loopAwaitFinallyEnvelopeFormat || format === loopFinallyEnvelopeFormat || format === loopEnvelopeFormat || format === cursorEnvelopeFormat || format === linkedOwnedRecordFormat || format === linkedOwnedRecordNestedFormat || format === linkedOwnedRecordCallableFormat || format === linkedOwnedRecordOrdinaryFormat || format === linkedOwnedRecordMethodFormat || format === linkedOwnedRecordArgumentFormat || format === linkedOwnedRecordPrototypeFormat || format === linkedOwnedRecordAccessorFormat || format === linkedOwnedRecordSetterFormat || format === linkedOwnedRecordUpdateFormat || format === linkedOwnedRecordClassFormat || format === linkedOwnedClassArrayCompositionFormat || format === linkedOwnedLocalClassArrayCompositionFormat || format === linkedOwnedIntrinsicClassArrayCompositionFormat || format === linkedOwnedMultiResumeClassArrayFormat || format === linkedOwnedResumableClassArrayFormat || format === linkedOwnedImportedConstructorFormat || format === linkedOwnedRecordDerivedFormat || format === linkedOwnedRecordSuperFormat || format === linkedOwnedRecordPrivateFormat || format === linkedOwnedRecordDerivedPrivateFormat || format === linkedOwnedRecordKeyFormat || format === linkedOwnedRecordOwnKeysFormat || format === linkedOwnedRecordDescriptorFormat || format === linkedOwnedRecordIntegrityFormat || format === linkedOwnedRecordArrayFormat || format === linkedOwnedRecordArraySpreadFormat || format === linkedOwnedRecordArrayDefaultsFormat || format === linkedOwnedRecordArrayBindingFormat || format === linkedOwnedArrayForOfFormat || format === linkedOwnedIteratorFormat || format === linkedOwnedGeneratorIteratorFormat || format === linkedOwnedGeneratorDirectFormat || format === linkedOwnedAsyncGeneratorFormat || format === linkedOwnedAsyncCompletionFormat || format === linkedOwnedQueuedAsyncFormat || format === linkedOwnedQueuedAsyncTapesFormat || format === linkedNamespaceGraphFormat || format === linkedNamespaceAsyncFormat || format === linkedNamespaceCallableFormat || format === linkedUnicodeNamespaceExportsFormat || format === linkedQuotedNamespaceExportsFormat || format === linkedNamespaceExportsFormat || format === linkedDefaultCallableFormat || format === linkedDynamicBlockedFormat || format === linkedJsonHostFormat || format === linkedImportMetaFormat || format === linkedDynamicBranchFormat || format === linkedDynamicIntrinsicBranchesFormat || format === linkedDynamicIntrinsicDagFormat || format === linkedDynamicSharedIntrinsicDagFormat || format === linkedDynamicIntrinsicCondensationFormat || format === linkedDynamicEagerDeferredIntrinsicFormat || format === linkedDynamicJoinFormat || format === linkedDynamicCatchFormat || format === linkedSyncOpenFormat || Object.hasOwn(chordModes, format)) return format
  if (sccSize >= 4) return linkedEnvelopeBoundedRingCapability
  if (sccSize === 3) return linkedEnvelopeRingCapability
  if (sccSize === 2) return linkedEnvelopePairedCapability
  if (imports) return pauses ? linkedEnvelopeDynamicAwaitCapability : linkedEnvelopeDynamicCapability
  return pauses > 1 ? linkedEnvelopeQueuedCapability : linkedEnvelopeFormat
}

export function createLinkedModuleStepper(envelope, options = undefined) {
  if (Object.hasOwn(chordModes, envelope?.format)) return createChordStepper(envelope, options)
  const { modules, cells, scope, scheduled, cycleRoot, namespaceRoute, joinTarget, deferredIntrinsicDag, ownedComposition, jsonHost, namespaceJson, namespaceAwaitOwners, namespaceAwaitDependency, namespaceMutableFactoryUsed, namespaceAsyncClosureUsed, parallelAsyncClosures, scalarReplyOwners, stagedClosure, pauses, namespaceOrdinaryUndefinedUsed, namespaceOrdinaryBigIntUsed } = admit(envelope)
  const entry = envelope.entry
  // Do not retain arrays owned by the caller across step boundaries. Only
  // admitted, bounded module records are copied into machine-owned state.
  for (const [url, record] of modules) {
    record.m = structuredClone(record.m)
    scheduled.set(url, [...scheduled.get(url)])
  }
  let exportRead, fixtureReply, namespaceReplies, cleanupCompletion
  const sameFixtureTurn = options != null && Object.hasOwn(options, 'fixtureReplyBatch')
  const replyKey = sameFixtureTurn ? 'fixtureReplyBatch' : 'fixtureReplies'
  assert(!sameFixtureTurn || parallelAsyncClosures, 'Single fixture turn requires two independent async closure owners')
  if (namespaceAwaitOwners) {
    const replies = options?.[replyKey]
    assert((shape(options, replyKey) || shape(options, 'exportRead,' + replyKey)) &&
      bounded(replies, stagedClosure?.stages ?? 2) && replies.length >= (sameFixtureTurn ? 2 : 1),
    'Invalid owned namespace fixture replies')
    // Preflight the script against graph-derived eligibility. Actual
    // delivery also checks the machine's live suspension occurrence.
    const eligible = new Set(namespaceAwaitOwners.filter((owner) => namespaceAwaitDependency?.owner !== owner))
    let stageEligible = stagedClosure ? 1 : null
    let liveSite = stagedClosure?.sites ? 1 : null, pending, handler, iteration = 1, outerIteration = stagedClosure?.continuation.outerLoop ? 1 : undefined
    let stack = stagedClosure?.nestedHandlers ? closureHandlerStack(stagedClosure.delta) : stagedClosure?.loopFinally ? loopClosureHandlerStack(stagedClosure.delta) : null
    const stageArgument = stagedClosure && modules.get(stagedClosure.owner).m.steps
      .find(([tag]) => tag === 'async-closure-write')[3]
    let retained = stagedClosure?.continuation && !stagedClosure.retainedCallable ? initializeClosureLocal(stagedClosure.delta, stageArgument) : undefined
    namespaceReplies = replies.map((reply) => {
      const expectsScalar = (reply?.fulfilled === true || stagedClosure?.catcher && (reply?.site === 1 || stagedClosure.nestedHandlers && (reply?.site === 2 || stagedClosure.nestedFinally && reply?.site === 3)) && reply.fulfilled === false) &&
        scalarReplyOwners.has(reply.owner)
      const keys = 'fulfilled,occurrence,owner' + (stagedClosure?.sites ? ',site' : '') + (expectsScalar ? ',value' : '')
      assert(shape(reply, keys) && (!stagedClosure?.sites || reply.site === liveSite) &&
        (!expectsScalar || closureNumber(reply.value)) && typeof reply.fulfilled === 'boolean' &&
        (stagedClosure ? stageEligible !== null && reply.owner === stagedClosure.owner && reply.occurrence === stageEligible :
          reply.occurrence === 1 && eligible.delete(reply.owner)),
      'Invalid owned namespace fixture replies: inactive or stale owner')
      if (stagedClosure) {
        const effect = stepClosureContinuation(stagedClosure.delta, { site: liveSite ?? stageEligible,
          occurrence: stageEligible, argument: stageArgument, local: retained, caught: pending,
          fulfilled: reply.fulfilled, reply: reply.value, stack, handler, iteration, outerIteration })
        iteration = effect.iteration ?? iteration
        outerIteration = effect.outerIteration ?? outerIteration
        liveSite = effect.next
        retained = effect.local
        pending = stagedClosure.loopFinally && effect.next === 1 ? undefined : effect.completion
        handler = effect.handler
        stack = effect.stack
        stageEligible = liveSite === null ? null : stageEligible + 1
        eligible.delete(reply.owner)
      }
      if (reply.owner === namespaceAwaitDependency?.after && reply.fulfilled) eligible.add(namespaceAwaitDependency.owner)
      return { ...reply }
    })
    assert(!eligible.size && stageEligible === null, 'Invalid owned namespace fixture replies: missing eligible owner')
  }
  if (joinTarget && ![linkedDynamicIntrinsicBranchesFormat,linkedDynamicIntrinsicDagFormat,linkedDynamicSharedIntrinsicDagFormat,linkedDynamicIntrinsicCondensationFormat,linkedDynamicEagerDeferredIntrinsicFormat].includes(envelope.format)) {
    assert(shape(options, 'fixtureReply') && shape(options.fixtureReply, 'fulfilled,module') &&
      options.fixtureReply.module === joinTarget && typeof options.fixtureReply.fulfilled === 'boolean',
    'Joined import requires its target-scoped fixture reply')
    fixtureReply = { ...options.fixtureReply }
  } else if (options !== undefined && (!namespaceAwaitOwners || Object.hasOwn(options, 'exportRead'))) {
    assert(shape(options, namespaceAwaitOwners ? 'exportRead,' + replyKey : 'exportRead') &&
      shape(options.exportRead, 'cell,export,module,type'), 'Invalid export read descriptor')
    const spec = options.exportRead
    assert(moduleId(spec.module) && ([linkedOwnedRecordFormat, linkedOwnedRecordAliasFormat, linkedOwnedRecordNestedFormat, linkedOwnedRecordCallableFormat, linkedOwnedRecordOrdinaryFormat, linkedOwnedRecordMethodFormat, linkedOwnedRecordArgumentFormat, linkedOwnedRecordPrototypeFormat, linkedOwnedRecordAccessorFormat, linkedOwnedRecordSetterFormat, linkedOwnedRecordUpdateFormat, linkedOwnedRecordClassFormat, linkedOwnedClassArrayCompositionFormat, linkedOwnedLocalClassArrayCompositionFormat, linkedOwnedIntrinsicClassArrayCompositionFormat, linkedOwnedMultiResumeClassArrayFormat, linkedOwnedResumableClassArrayFormat, linkedOwnedImportedConstructorFormat, linkedOwnedRecordDerivedFormat, linkedOwnedRecordSuperFormat, linkedOwnedRecordPrivateFormat, linkedOwnedRecordDerivedPrivateFormat, linkedOwnedRecordKeyFormat, linkedOwnedRecordOwnKeysFormat, linkedOwnedRecordDescriptorFormat, linkedOwnedRecordIntegrityFormat, linkedOwnedRecordArrayFormat, linkedOwnedRecordArraySpreadFormat, linkedOwnedRecordArrayDefaultsFormat, linkedOwnedRecordArrayBindingFormat, linkedOwnedArrayForOfFormat, linkedOwnedIteratorFormat, linkedOwnedGeneratorIteratorFormat, linkedOwnedGeneratorDirectFormat, linkedOwnedAsyncGeneratorFormat, linkedOwnedAsyncCompletionFormat, linkedOwnedQueuedAsyncFormat, linkedOwnedQueuedAsyncTapesFormat].includes(envelope.format) ? ownedRecordName(spec.export) : [linkedUnicodeNamespaceExportsFormat, linkedNamespaceGraphFormat].includes(envelope.format) ? unicodeExportName(spec.export) : [linkedQuotedNamespaceExportsFormat, linkedNamespaceAsyncFormat].includes(envelope.format) ? quotedExportName(spec.export) : spec.export === 'default' || name(spec.export)) &&
      typeof spec.cell === 'string' && (spec.type === 'number' || spec.type === 'boolean' || ['null', 'string', 'undefined', 'bigint'].includes(spec.type) &&
        [...cells.values()].some(cell => cell.ordinaryResult === spec.type)), 'Invalid export read descriptor')
    assert(scope.has(spec.module), 'Export read module outside entry scope')
    const binding = modules.get(spec.module).m.exports.find(([n]) => n === spec.export)
    assert(binding, 'Export missing or unresolved')
    assert(binding[1] === spec.cell && !cells.get(spec.cell).callable && !cells.get(spec.cell).ownedRecord && !cells.get(spec.cell).importIdentity, 'Export read cell provenance mismatch')
    exportRead = { module: spec.module, export: spec.export, cell: spec.cell, type: spec.type }
  }
  const synchronousThrows = new WeakSet()
  const ownedMemberThrows = new WeakSet()
  const callableBodies = new WeakMap(), activationInspections = namespaceMutableFactoryUsed && pauses ? new Map() : null
  // Mode comes from the admitted instruction, never caller arguments.
  function resolveCallable(callable, mode) {
    const body = callableBodies.get(callable)
    assert(body && (mode === 'factory' ? body.parameter !== undefined :
      body.parameter === undefined && (mode === 'async') === (body.awaitedOutcome !== undefined)),
    'Invalid modeled callable identity')
    return body
  }
  function registerCallable(body) {
    const callable = Object.freeze({})
    callableBodies.set(callable, body)
    return callable
  }
  function literalCallable(operand, origin) {
    let body
    if (operand?.[0] === 'factory-create') body = { parameter: operand[1], delta: operand[2], awaitedOutcome: operand[3] }
    else if (operand?.[0] === 'factory-call') {
      const factory = resolveCallable(read(operand[1]), 'factory')
      const activation = { name: factory.parameter, value: operand[2] }
      body = factory.delta === undefined ? { activation: Object.freeze(activation) } :
        { activation, delta: factory.delta, origin, factory: operand[1], awaitedOutcome: factory.awaitedOutcome }
      if (factory.delta !== undefined && activationInspections) activationInspections.set(origin, body)
    } else if (operand?.[0] === 'closure-choice') body = { choice: operand.slice(1) }
    else if (isBoundedOrdinaryBody(operand)) body = { ordinary: operand, origin }
    else if (isBoundedRecursiveBody(operand)) body = { recursion: operand, origin }
    else body = operand?.[0] === 'capture' ? { capture: operand[1] } : { literal: operand }
    return registerCallable(body)
  }
  function allocateIterationCallable(frame, url, value, name = stagedClosure.delta[4], sharedCell) {
    const binding = stagedClosure.delta[3]
    const cell = sharedCell ?? Object.freeze({ name: binding, value })
    const record = Object.freeze({ name, binding, value, allocatedAt: frame.site, occurrence: frame.occurrence })
    const owned = { record, handle: registerCallable({ activation: cell }), ...(sharedCell ? { sharedCell } : {}) }
    signals.push({ kind: 'allocate-nested-callable', module: url, closure: frame.cell, ...record })
    return owned
  }
  function invokeCallable(callable, caller, resuming = false, argument, fulfilled = true, reply, frame, skipEffect = false, continuationJob) {
    const body = resolveCallable(callable, resuming ? 'async' : 'sync')
    if (body.ordinary) {
      const { result, completion, events } = runBoundedOrdinaryCall(body.origin, body.ordinary,
        id => resolveCallable(read(id), 'sync').ordinary, argument, cells.get(body.origin).ordinaryBudget)
      for (const [kind, owner, value] of events) {
        if (kind !== 'observe') continue
        const module = owner.split(':')[0]
        trace.push([module, value])
        signals.push({ kind: 'observe', module, value: scalar(value) })
      }
      signals.push({ kind: 'bounded-ordinary-call', module: caller, closure: body.origin, events })
      if (completion) {
        const token = Object.freeze({ ...completion })
        synchronousThrows.add(token)
        throw token
      }
      return result
    }
    if (body.recursion) {
      const { result, events } = runBoundedRecursiveCall(body.recursion, argument)
      signals.push({ kind: 'bounded-recursive-call', module: caller, closure: body.origin, events })
      return result
    }
    if (body.choice) {
      const [selector, threshold, left, right] = body.choice
      return invokeCallable(read(read(selector) < threshold ? left : right), caller)
    }
    if (body.delta?.[0] === 'nested-reply-call' && fulfilled) {
      // Only the selected owned resume can reach this point. The nested
      // handle is not serialized or exposed via the step inspection.
      assert(frame && continuationJob && Number.isInteger(reply) && reply >= 0 && reply <= 9999,
        'Invalid nested callable resume')
      const [_, , binding, name] = body.delta
      const nested = registerCallable({ activation: Object.freeze({ name: binding, value: reply }) })
      signals.push({ kind: 'allocate-nested-callable', module: caller, closure: frame.cell, occurrence: continuationJob.occurrence, name })
      reply = invokeCallable(nested, caller)
    }
    if (body.delta !== undefined) {
      const completion = frame?.graph.family === 'direct-closure' ?
        stepClosureContinuation(body.delta, { site: frame.graph.entry, occurrence: continuationJob?.occurrence ?? 1,
          argument, captured: body.activation.value, local: frame.retained, fulfilled, reply }).completion :
        stepClosureAddition(body.delta, body.activation.value, argument, fulfilled ? 'fulfill' : 'reject', reply, frame?.retained, skipEffect)
      if (completion.kind === 'reject') return undefined
      const { before, after } = completion.write
      body.activation.value = after
      if (completion.retained !== undefined) frame.retained = completion.retained
      signals.push({ kind: 'write-parameter-cell', module: caller, closure: body.origin,
        factory: body.factory, parameter: body.activation.name, before, after, ...(completion.reads ? { reads: completion.reads } : {}), ...(completion.localWrites ? { localWrites: completion.localWrites } : {}) })
    }
    const result = body.capture ? read(body.capture) : body.activation ? body.activation.value : body.literal
    assert(Number.isInteger(result), 'Invalid modeled callable result')
    return result
  }
  if ([linkedDefaultCallableFormat, linkedNamespaceCallableFormat, linkedNamespaceGraphFormat].includes(envelope.format)) {
    // Source graph is fully admitted; only reachable declarations are
    // instantiated. Lexical default callable cells remain uninitialized.
    for (const [id, cell] of cells) {
      if (cell.callable === 'hoist-default-callable' && scope.has(id.split(':')[0])) {
        cell.ready = true
        cell.value = literalCallable(cell.literal)
      }
    }
  }
  let accessorModule, accessorDepth = 0, accessorBudget = 128
  const ownedAccessorThrows = new WeakSet()
  const ownedSetterThrows = new WeakSet(), ownedConstructorThrows = new WeakSet(), ownedClassesRuntime = new Map()
  const propertyKeys = createOwnedPropertyKeys()
  const ownedHeap = createOwnedRecordHeap(![linkedOwnedRecordAccessorFormat, linkedOwnedRecordSetterFormat, linkedOwnedRecordUpdateFormat, linkedOwnedRecordClassFormat, linkedOwnedClassArrayCompositionFormat, linkedOwnedLocalClassArrayCompositionFormat, linkedOwnedIntrinsicClassArrayCompositionFormat, linkedOwnedMultiResumeClassArrayFormat, linkedOwnedResumableClassArrayFormat, linkedOwnedImportedConstructorFormat, linkedOwnedRecordDerivedFormat, linkedOwnedRecordSuperFormat, linkedOwnedRecordPrivateFormat, linkedOwnedRecordDerivedPrivateFormat, linkedOwnedRecordKeyFormat, linkedOwnedRecordOwnKeysFormat, linkedOwnedRecordDescriptorFormat, linkedOwnedRecordIntegrityFormat, linkedOwnedRecordArrayFormat, linkedOwnedRecordArraySpreadFormat, linkedOwnedRecordArrayDefaultsFormat, linkedOwnedRecordArrayBindingFormat, linkedOwnedArrayForOfFormat, linkedOwnedIteratorFormat, linkedOwnedGeneratorIteratorFormat, linkedOwnedGeneratorDirectFormat, linkedOwnedAsyncGeneratorFormat, linkedOwnedAsyncCompletionFormat, linkedOwnedQueuedAsyncFormat, linkedOwnedQueuedAsyncTapesFormat].includes(envelope.format) ? null : (holder, receiver, key, body) => {
    if (!accessorModule || accessorDepth >= 4 || accessorBudget-- <= 0) throw Error('Owned getter evaluation budget exhausted')
    accessorDepth++
    try {
      const url = accessorModule, holderId = ownedHeap.idOf(holder), receiverId = ownedHeap.idOf(receiver)
      signals.push({ kind: 'owned-getter-enter', module: url, key, holder: holderId, receiver: receiverId })
      const outcome = runOwnedGetter(body, 'getter:' + holderId + ':' + key, field => ownedHeap.read(receiver, field), value => {
        trace.push([url, value])
        signals.push({ kind: 'owned-getter-observe', module: url, key, value: scalar(value) })
      })
      if (outcome.completion) {
        const token = Object.freeze(outcome.completion)
        ownedAccessorThrows.add(token)
        throw token
      }
      signals.push({ kind: 'owned-getter-return', module: url, key, value: scalar(outcome.result) })
      return outcome.result
    } finally { accessorDepth-- }
  }, ![linkedOwnedRecordSetterFormat, linkedOwnedRecordUpdateFormat, linkedOwnedRecordClassFormat, linkedOwnedClassArrayCompositionFormat, linkedOwnedLocalClassArrayCompositionFormat, linkedOwnedIntrinsicClassArrayCompositionFormat, linkedOwnedMultiResumeClassArrayFormat, linkedOwnedResumableClassArrayFormat, linkedOwnedImportedConstructorFormat, linkedOwnedRecordDerivedFormat, linkedOwnedRecordSuperFormat, linkedOwnedRecordPrivateFormat, linkedOwnedRecordDerivedPrivateFormat, linkedOwnedRecordKeyFormat, linkedOwnedRecordOwnKeysFormat, linkedOwnedRecordDescriptorFormat, linkedOwnedRecordIntegrityFormat, linkedOwnedRecordArrayFormat, linkedOwnedRecordArraySpreadFormat, linkedOwnedRecordArrayDefaultsFormat, linkedOwnedRecordArrayBindingFormat, linkedOwnedArrayForOfFormat, linkedOwnedIteratorFormat, linkedOwnedGeneratorIteratorFormat, linkedOwnedGeneratorDirectFormat, linkedOwnedAsyncGeneratorFormat, linkedOwnedAsyncCompletionFormat, linkedOwnedQueuedAsyncFormat, linkedOwnedQueuedAsyncTapesFormat].includes(envelope.format) ? null : (holder, receiver, key, body, value) => {
    if (!accessorModule || accessorDepth >= 4 || accessorBudget-- <= 0) throw Error('Owned setter evaluation budget exhausted')
    accessorDepth++
    try {
      const url = accessorModule, holderId = ownedHeap.idOf(holder), receiverId = ownedHeap.idOf(receiver)
      signals.push({ kind: 'owned-setter-enter', module: url, key, holder: holderId, receiver: receiverId, argument: scalar(value) })
      const outcome = runOwnedSetter(body, 'setter:' + holderId + ':' + key, value,
        field => ownedHeap.read(receiver, field), (field, rhs) => {
          if (!ownedHeap.assignScalar(receiver, field, rhs, false)) signals.push({ kind: 'owned-setter-write', module: url,
            receiver: receiverId, key: String(field), value: scalar(rhs) })
        })
      if (outcome.completion) {
        const token = Object.freeze(outcome.completion)
        ownedSetterThrows.add(token)
        throw token
      }
      signals.push({ kind: 'owned-setter-return', module: url, key })
    } finally { accessorDepth-- }
  }, ![linkedOwnedRecordPrivateFormat, linkedOwnedRecordDerivedPrivateFormat].includes(envelope.format) ? null : (kind, classId, receiver) => {
    signals.push({ kind: 'owned-private-' + kind, module: accessorModule, brand: classId, receiver })
  }, propertyKeys)
  if ([linkedOwnedRecordFormat, linkedOwnedRecordAliasFormat, linkedOwnedRecordNestedFormat, linkedOwnedRecordCallableFormat, linkedOwnedRecordOrdinaryFormat, linkedOwnedRecordMethodFormat, linkedOwnedRecordArgumentFormat, linkedOwnedRecordPrototypeFormat, linkedOwnedRecordAccessorFormat, linkedOwnedRecordSetterFormat, linkedOwnedRecordUpdateFormat, linkedOwnedRecordClassFormat, linkedOwnedClassArrayCompositionFormat, linkedOwnedLocalClassArrayCompositionFormat, linkedOwnedIntrinsicClassArrayCompositionFormat, linkedOwnedMultiResumeClassArrayFormat, linkedOwnedResumableClassArrayFormat, linkedOwnedImportedConstructorFormat, linkedOwnedRecordDerivedFormat, linkedOwnedRecordSuperFormat, linkedOwnedRecordPrivateFormat, linkedOwnedRecordDerivedPrivateFormat, linkedOwnedRecordKeyFormat, linkedOwnedRecordOwnKeysFormat, linkedOwnedRecordDescriptorFormat, linkedOwnedRecordIntegrityFormat, linkedOwnedRecordArrayFormat, linkedOwnedRecordArraySpreadFormat, linkedOwnedRecordArrayDefaultsFormat, linkedOwnedRecordArrayBindingFormat, linkedOwnedArrayForOfFormat, linkedOwnedIteratorFormat, linkedOwnedGeneratorIteratorFormat, linkedOwnedGeneratorDirectFormat, linkedOwnedAsyncGeneratorFormat, linkedOwnedAsyncCompletionFormat, linkedOwnedQueuedAsyncFormat, linkedOwnedQueuedAsyncTapesFormat].includes(envelope.format)) for (const [id, cell] of cells) {
    if (!scope.has(id.split(':')[0])) continue
    if (cell.ownedRecord === 'var') cell.ready = true
    if (cell.ownedCallable && cell.ownedRecord !== 'alias') { cell.ready = true; cell.value = ownedHeap.makeCallable(cell.ownedBody, id) }
  }
  const asyncFrames = new Map()
  const trace = [], signals = [], namespaces = new Map(), namespaceTargets = new Map(),
    states = new Map(), pending = [{ kind: 'start', url: entry }], waits = new Map()
  for (const url of modules.keys()) states.set(url, { phase: 'unstarted', pc: 0, dfsIndex: null })
  let sequence = 0, dfs = 0, stepIndex = 0, waitingImport, join, namespaceReplyIndex = 0
  const suspendedNamespace = new Map()
  const intrinsicBranchMode = [linkedDynamicIntrinsicBranchesFormat,linkedDynamicIntrinsicDagFormat,linkedDynamicSharedIntrinsicDagFormat,linkedDynamicIntrinsicCondensationFormat,linkedDynamicEagerDeferredIntrinsicFormat].includes(envelope.format)
  const branchMode = intrinsicBranchMode || envelope.format === linkedDynamicBranchFormat
  const branchContinuations = new Map()
  const ownedAwaitSites=ownedComposition?.awaitSites??(ownedComposition?.awaitSite===undefined?[]:[ownedComposition.awaitSite])
  const ownedResume=ownedAwaitSites.length>0
  const staticIntrinsicProvider=ownedResume?{module:entry}:ownedComposition?.asyncProvider
  const intrinsicGraph=deferredIntrinsicDag??(staticIntrinsicProvider?{target:staticIntrinsicProvider.module,members:[staticIntrinsicProvider.module]}:undefined)
  const intrinsicSignalPrefix=staticIntrinsicProvider?'intrinsic-dependency':'intrinsic-import-dag'
  const sharedDeferred=Boolean(deferredIntrinsicDag?.targets), requestedIntrinsicRoots=new Set()
  const bindingKey = (url, name) => branchMode ? url + ':' + name : name
  let asyncIteratorFailure
  const ownedAsyncLoops=new Map(), queuedAsyncGenerators=new Map(), queuedAsyncResults=new Map(), queuedAsyncAwaiters=new Map()
  const iteratorPlans = new Map(), generatorInstances = new Map(), generatorResults = new Map()
  const scalar = (value) => value === undefined ? { kind: 'undefined' } :
    typeof value === 'bigint' ? { kind: 'bigint', value: String(value) } : { kind: value === null ? 'null' : typeof value, value }
  const expandArray = (url, source) => {
    const out = ownedHeap.arrayValues(read(source))
    signals.push({ kind: 'owned-array-spread', module: url, cell: source, values: out.map(scalar) })
    return out
  }
  const initializeScalar = (url, cellId, value, kind = 'init') => {
    const cell = cells.get(cellId)
    cell.value = value
    cell.ready = true
    signals.push({kind, module: url, cell: cellId, value: scalar(value)})
  }
  const phase = (url, next) => {
    const state = states.get(url)
    signals.push({ kind: 'phase', module: url, from: state.phase, to: next, pc: state.pc })
    state.phase = next
  }
  const enqueue = (job) => {
    signals.push({ kind: 'enqueue', job: { ...job } })
    pending.push(job)
  }
  const read = (id) => {
    const cell = cells.get(id)
    if (!cell.ready) throw new ReferenceError('TDZ')
    return cell.value
  }
  const awaitBinding = (url, name) => {
    const id = bindingKey(url, name)
    if (!namespaces.has(id)) throw new ReferenceError('TDZ')
    return namespaces.get(id)
  }
  const meta = createImportMetaRegistry()
  const staticNamespaceCache = new Map()
  function namespaceObject(moduleId) {
    if (staticNamespaceCache.has(moduleId)) return staticNamespaceCache.get(moduleId)
    const object = Object.create(null)
    staticNamespaceCache.set(moduleId, object)
    // Internal reference view only. Exact exotic descriptor flags are not
    // exposed. Getter reads preserve defining-cell identity and TDZ.
    for (const [key, ref] of modules.get(moduleId).m.exports) {
      Object.defineProperty(object, key, { enumerable: true,
        get: () => typeof ref === 'string' ? read(ref) : namespaceObject(ref[1]) })
    }
    return Object.freeze(object)
  }
  function namespaceValue(url, parts) {
    let value = namespaceObject(namespaceRoute(url, [parts[0]])[1])
    for (const key of parts.slice(1)) value = value[key]
    return value
  }
  function evaluatedOwnedKey(key) {
    const binding = ownedSymbolBinding(key)
    return binding ? propertyKeys.resolve(read(binding)) : key
  }
  function applyOwnedDefinition(url, id, key, entries, reflect = false) {
    const update = Object.fromEntries(entries.map(([flag, value]) => [flag, flag === 'value' ? value[1] : value]))
    const target = read(id)
    let accepted = true
    try { ownedHeap.defineData(target, evaluatedOwnedKey(key), update) } catch (error) {
      if (!reflect || !(error instanceof TypeError) || !ownedDescriptorRefusal(error.message)) throw error
      accepted = false
    }
    signals.push({ kind: 'owned-data-define', module: url, cell: id, fields: entries.map(([field]) => field),
      ...(reflect ? { accepted } : {}) })
    return accepted
  }
  function ownedDescriptorRefusal(reason) {
    return ['Owned data descriptor redefinition rejected', 'Owned data property is not writable',
      'Owned data property is not configurable', 'Owned own data descriptor is absent', 'Owned object is not extensible',
      'Owned ArraySetLength rejected', 'Owned array length is not writable'].includes(reason)
  }
  function storeOwnedScalar(url, cell, receiver, key, value) {
    if (!ownedHeap.assignScalar(receiver, key, value)) signals.push({ kind: 'owned-record-write', module: url,
      cell, key: propertyKeys.journal(key), value: scalar(value) })
  }
  const evalOperand = (url, [kind, value, property, args]) => {
    if (kind === 'owned-string') return value
    if (kind === 'owned-reflect-define-data') return applyOwnedDefinition(url, value, property, args, true)
    if (kind === 'owned-is-extensible') return ownedHeap.isExtensible(read(value))
    if (kind === 'owned-descriptor-flag') {
      const descriptor = ownedHeap.ownDataDescriptor(read(value), evaluatedOwnedKey(property))
      if (!descriptor) throw new TypeError('Owned own data descriptor is absent')
      const answer = descriptor[args]
      signals.push({ kind: 'owned-data-flag', module: url, cell: value, flag: args, answer })
      return answer
    }
    if (kind === 'owned-key-at-is') {
      const keys = ownedHeap.ownDataKeys(read(value))
      const expected = propertyKeys.resolve(evaluatedOwnedKey(args))
      const matches = keys[property] === expected
      signals.push({ kind: 'owned-key-query', module: url, cell: value, index: property, matches })
      return matches
    }
    if (kind === 'owned-set' || kind === 'owned-update-add') {
      function store(receiver, key, rhs) {
        storeOwnedScalar(url, value, receiver, key, rhs)
      }
      if (kind === 'owned-set') {
        const receiver = read(value), key = evaluatedOwnedKey(property), rhs = evalOperand(url, args)
        store(receiver, key, rhs)
        return rhs
      }
      function asCompletion(operation) {
        try { return ownedExpressionValue(operation()) } catch (error) {
          if (error && typeof error === 'object' && (ownedAccessorThrows.has(error) || ownedSetterThrows.has(error) ||
              ownedMemberThrows.has(error))) return error
          throw error
        }
      }
      const outcome = reduceOwnedMemberUpdate({
        reference: () => {
          const receiver = read(value), key = property
          signals.push({ kind: 'owned-update-reference', module: url, cell: value, key: String(key),
            receiver: ownedHeap.idOf(receiver) })
          return ownedExpressionValue({ receiver, key })
        },
        get: ({ receiver, key }) => asCompletion(() => ownedHeap.read(receiver, key)),
        rhs: () => asCompletion(() => evalOperand(url, args)),
        apply: (left, right) => {
          const result = addOwnedNumbers(left, right)
          signals.push({ kind: 'owned-update-add', module: url, left, right, result })
          return ownedExpressionValue(result)
        },
        set: ({ receiver, key }, result) => asCompletion(() => store(receiver, key, result)),
      })
      if (outcome.kind === 'throw') throw outcome
      return outcome.value
    }
    if (kind === 'owned-member-call') {
      const richArguments = [linkedOwnedRecordArgumentFormat, linkedOwnedRecordPrototypeFormat, linkedOwnedRecordAccessorFormat, linkedOwnedRecordSetterFormat, linkedOwnedRecordUpdateFormat, linkedOwnedRecordClassFormat, linkedOwnedClassArrayCompositionFormat, linkedOwnedLocalClassArrayCompositionFormat, linkedOwnedIntrinsicClassArrayCompositionFormat, linkedOwnedMultiResumeClassArrayFormat, linkedOwnedResumableClassArrayFormat, linkedOwnedImportedConstructorFormat, linkedOwnedRecordDerivedFormat, linkedOwnedRecordSuperFormat, linkedOwnedRecordPrivateFormat, linkedOwnedRecordDerivedPrivateFormat, linkedOwnedRecordKeyFormat, linkedOwnedRecordOwnKeysFormat, linkedOwnedRecordDescriptorFormat, linkedOwnedRecordIntegrityFormat, linkedOwnedRecordArrayFormat, linkedOwnedRecordArraySpreadFormat, linkedOwnedRecordArrayDefaultsFormat, linkedOwnedRecordArrayBindingFormat, linkedOwnedArrayForOfFormat, linkedOwnedIteratorFormat, linkedOwnedGeneratorIteratorFormat, linkedOwnedGeneratorDirectFormat, linkedOwnedAsyncGeneratorFormat, linkedOwnedAsyncCompletionFormat, linkedOwnedQueuedAsyncFormat, linkedOwnedQueuedAsyncTapesFormat].includes(envelope.format)
      const outcome = reduceOwnedMemberCall({
        reference: () => {
          const receiver = read(value)
          const key = evaluatedOwnedKey(property), target = ownedHeap.memberValue(receiver, key)
          // /6 only has inert literal actuals. Keep its legacy journal for
          // non-callable references, without changing the common reduction.
          if (richArguments || ownedHeap.isCallable(target)) signals.push({
            kind: 'owned-member-reference', module: url, cell: value, key: propertyKeys.journal(key),
            receiver: ownedHeap.idOf(receiver), target: ownedHeap.idOf(target) ?? null,
          })
          return ownedExpressionValue({ receiver, target })
        },
        argument: tree => richArguments ? executeOwnedArgumentTree(tree, {
          read: (ref, key) => {
            let object = read(ref)
            const keys = Array.isArray(key) && !ownedSymbolBinding(key) ? key : [evaluatedOwnedKey(key)]
            for (const segment of keys.slice(0, -1)) {
              object = ownedHeap.memberValue(object, segment)
              if (object === undefined) return ownedMemberError('Cannot read properties of undefined', 'argument-GetValue')
              if (!ownedHeap.isHandle(object)) throw Error('Primitive intermediate outside owned argument profile')
            }
            const result = ownedHeap.read(object, keys.at(-1))
            signals.push({ kind: 'owned-argument-read', module: url, cell: ref, key: propertyKeys.journal(keys.at(-1)),
              ...(keys.length > 1 ? { path: keys.map(String) } : {}), value: scalar(result) })
            return ownedExpressionValue(result)
          },
          assign: (ref, key, fn) => {
            const object = read(ref), replacement = read(fn)
            const resolved = evaluatedOwnedKey(key)
            ownedHeap.installMethod(object, resolved, replacement)
            signals.push({ kind: 'owned-argument-install', module: url, cell: ref, key: propertyKeys.journal(resolved),
              receiver: ownedHeap.idOf(object), target: ownedHeap.idOf(replacement) })
            return ownedExpressionValue(replacement)
          },
          assignSymbol: (binding, from) => {
            const token = read(from)
            cells.get(binding).value = token
            signals.push({ kind: 'owned-key-binding-write', module: url, cell: binding, key: propertyKeys.journal(token) })
            return ownedExpressionValue(token)
          },
        }) : ownedExpressionValue(tree),
        isCallable: ownedHeap.isCallable,
        invoke: (target, actuals, receiver) => ownedHeap.call(target, actuals,
          event => signals.push({ kind: 'owned-ordinary-frame', module: url, event }), receiver, true,
          [linkedOwnedRecordSuperFormat, linkedOwnedRecordDerivedPrivateFormat].includes(envelope.format) ? ref => signals.push({ kind: 'owned-super-reference', module: url, ...ref }) : null),
      }, args)
      if (outcome.kind === 'throw') {
        const token = Object.freeze(outcome)
        ownedMemberThrows.add(token)
        throw token
      }
      return outcome.value
    }
    if(kind==='import-cell-identical')return read(value)===read(property)
    if (kind === 'owned-generator-result-get') return generatorResults.get(value)[property]
    if (kind === 'owned-spread-call') {
      const target = read(value), actuals = []
      for (const operand of property) {
        const [tag, arg] = operand
        if (tag === 'owned-array-spread') actuals.push(...expandArray(url, arg))
        else actuals.push(evalOperand(url, operand))
      }
      if (!(cells.get(value).ownedDefaults ? validOwnedDefaultActuals(actuals) :
        validOwnedActuals(actuals) && cells.get(value).ownedArity === actuals.length))
        throw Error('Expanded arguments outside bounded ordinary numeric frame')
      const result = ownedHeap.call(target, actuals,
        event => signals.push({ kind: 'owned-ordinary-frame', module: url, event }), undefined, true)
      signals.push({ kind: 'owned-call', module: url, cell: value, argument: cells.get(value).ownedDefaults ? actuals.map(v => v === undefined ? scalar(v) : v) : actuals, result })
      return result
    }
    if (kind === 'owned-call') {
      const result = ownedHeap.call(read(value), property,
        event => signals.push({ kind: 'owned-ordinary-frame', module: url, event }), undefined,
        [linkedOwnedRecordMethodFormat, linkedOwnedRecordArgumentFormat, linkedOwnedRecordPrototypeFormat, linkedOwnedRecordAccessorFormat, linkedOwnedRecordSetterFormat, linkedOwnedRecordUpdateFormat, linkedOwnedRecordClassFormat, linkedOwnedClassArrayCompositionFormat, linkedOwnedLocalClassArrayCompositionFormat, linkedOwnedIntrinsicClassArrayCompositionFormat, linkedOwnedMultiResumeClassArrayFormat, linkedOwnedResumableClassArrayFormat, linkedOwnedImportedConstructorFormat, linkedOwnedRecordDerivedFormat, linkedOwnedRecordSuperFormat, linkedOwnedRecordPrivateFormat, linkedOwnedRecordDerivedPrivateFormat, linkedOwnedRecordKeyFormat, linkedOwnedRecordOwnKeysFormat, linkedOwnedRecordDescriptorFormat, linkedOwnedRecordIntegrityFormat, linkedOwnedRecordArrayFormat, linkedOwnedRecordArraySpreadFormat, linkedOwnedRecordArrayDefaultsFormat, linkedOwnedRecordArrayBindingFormat, linkedOwnedArrayForOfFormat, linkedOwnedIteratorFormat, linkedOwnedGeneratorIteratorFormat, linkedOwnedGeneratorDirectFormat, linkedOwnedAsyncGeneratorFormat, linkedOwnedAsyncCompletionFormat, linkedOwnedQueuedAsyncFormat, linkedOwnedQueuedAsyncTapesFormat].includes(envelope.format),
        [linkedOwnedRecordSuperFormat, linkedOwnedRecordDerivedPrivateFormat].includes(envelope.format) ? ref => signals.push({ kind: 'owned-super-reference', module: url, ...ref }) : null)
      signals.push({ kind: 'owned-call', module: url, cell: value, argument: property, result })
      return result
    }
    if (kind === 'owned-path') return ownedHeap.path(read(value), property)
    if (kind === 'owned-property') return ownedHeap.read(read(value), evaluatedOwnedKey(property))
    if (kind === 'namespace-keys') {
      const [, target] = namespaceRoute(url, [value])
      const object = namespaceObject(target)
      // ModuleNamespaceCreate sorts by UTF-16 code units. Do not enumerate
      // the ordinary internal view (which could reorder integer keys).
      const keys = modules.get(target).m.exports.map(([name]) => name)
      for (const key of keys) void object[key] // GetOwnProperty observes TDZ.
      return keys.join(',')
    }
    // The admitted nullary callable ignores its receiver and executes no
    // arbitrary source; getters pick up the current defining-cell body.
    if (kind === 'call-namespace-default') return invokeCallable(namespaceValue(url, value), url)
    if (kind === 'namespace-path') return namespaceValue(url, value)
    if (kind === 'namespace-identical') return namespaceValue(url, value) === namespaceValue(url, property)
    if (kind === 'closure-identical') return read(value) === read(property)
    if (kind === 'call-recursive') return invokeCallable(read(value), url, false, property)
    if (kind === 'call-default') return invokeCallable(read(value), url)
    if (kind === 'json-count') return namespaceJson.count(url, value)
    if (kind === 'json-host-scalar') return jsonHost.readObservation(value)
    if (kind === 'import-meta-url') return meta.readUrl(url)
    if (kind === 'import-meta-same') return meta.same(url, url)
    if (kind === 'cell') return read(value)
    if (kind === 'deferred-same') return awaitBinding(url, value) === awaitBinding(url, property)
    if (kind === 'deferred-member' || kind === 'deferred-has') {
      const id = awaitBinding(url, value).get(property)
      return kind === 'deferred-has' ? id !== undefined : id === undefined ? undefined : read(id)
    }
    return value
  }
  const ownedErrors=ownedComposition?.ownedErrorCells?createOwnedErrorStore():undefined
  const ownedRecordCompletions=ownedComposition?.ownedRecordCompletionCells?createOwnedRecordCompletionStore(ownedHeap):undefined
  const ownedSymbolCompletions=ownedComposition?.ownedSymbolCompletionCells?createOwnedSymbolCompletionStore(propertyKeys):undefined
  const inspectOwnedError=value=>ownedSymbolCompletions?.has(value)?ownedSymbolCompletions.project(value,'inspection'):
    ownedRecordCompletions?.has(value)?ownedRecordCompletions.project(value,'inspection'):
    ownedErrors?.has(value)?ownedErrors.project(value,'inspection'):
    ownedComposition?.mixedCompletion?inspectCompletionPrimitive(value,ownedComposition.exactCompletion):value
  const projectOwnedRejection=value=>ownedSymbolCompletions&&ownedSymbolCompletionRef(value)?ownedSymbolCompletions.project(ownedSymbolCompletions.get(value),'public'):
    ownedRecordCompletions&&ownedRecordCompletionRef(value)?ownedRecordCompletions.project(ownedRecordCompletions.get(value),'public'):
    ownedErrors&&ownedErrorReference(value)?ownedErrors.project(ownedErrors.get(value),'public'):
    ownedComposition?.mixedCompletion&&isCompletionPrimitivePayload(value,ownedComposition.exactCompletion)?
      inspectCompletionPrimitive(decodeCompletionPrimitive(value,ownedComposition.exactCompletion),ownedComposition.exactCompletion):value
  const inspectOwnedCompletion=record=>record?.kind==='throw'?{...record,value:inspectOwnedError(record.value)}:record
  const namespaceCache = new Map(), evaluationErrors = new Map(), caughtTargets = new Map()

  function runConstructorBody(url, classId, receiver, body, argument, brand = undefined, privateName = null) {
    const id = ownedHeap.idOf(receiver)
    const outcome = runOwnedReceiverWriter(body, 'construct:' + classId, argument, field => ownedHeap.read(receiver, field),
      (field, rhs, op) => {
        if (op === 'private-set') ownedHeap.writePrivate(receiver, brand, field, rhs)
        else {
          ownedHeap.assignScalar(receiver, field, rhs, false)
          signals.push({ kind: 'owned-constructor-write', module: url, receiver: id, key: String(field), value: scalar(rhs) })
        }
      }, privateName)
    if (outcome.completion) {
      const token = Object.freeze(outcome.completion)
      ownedConstructorThrows.add(token)
      throw token
    }
  }
  function constructBase(url, destination, classId, argument, newTarget) {
    const { body, brand, privateName } = ownedClassesRuntime.get(classId)
    const { prototype } = ownedClassesRuntime.get(newTarget)
    const receiver = ownedHeap.make(prototype), id = ownedHeap.idOf(receiver)
    signals.push({ kind: 'owned-constructor-enter', module: url, cell: destination, class: classId, receiver: id,
      prototype: ownedHeap.idOf(prototype), argument: scalar(argument), ...(classId !== newTarget ? { newTarget } : {}) })
    if (brand) ownedHeap.installPrivate(receiver, brand)
    runConstructorBody(url, classId, receiver, body, argument, brand, privateName)
    return receiver
  }
  function evaluate(url, instructionLimit = Infinity) {
    const state = states.get(url)
    const { m } = modules.get(url)
    if(instructionLimit===Infinity)phase(url, 'evaluating')
    const oldAccessorModule = accessorModule
    accessorModule = url
    try {
      while (state.pc < m.steps.length && state.pc < instructionLimit) {
        const [tag, dest, src, argument] = m.steps[state.pc++]
        if (tag === 'hoist-default-callable') continue
        if (tag === 'eval-default-callable') {
          Object.assign(cells.get(dest), { ready: true, value: literalCallable(src, dest) })
          signals.push({ kind: 'init-default-callable', module: url, cell: dest })
          continue
        }
        if (tag === 'write-default-callable') {
          read(dest)
          cells.get(dest).value = literalCallable(src)
          signals.push({ kind: 'write-default-callable', module: url, cell: dest })
          continue
        }
        if (tag === 'async-closure-write') {
          const callable = read(src), body = resolveCallable(callable, 'async')
          assert(!asyncFrames.has(url), 'Invalid async closure frame owner')
          const graph = cells.get(src).continuationGraph
          assert(graph && (stagedClosure ? graph.family !== 'direct-closure' : graph.family === 'direct-closure'),
            'Unexpected closure graph for admitted frame')
          const frame = { callable, cell: src, dest, phase: 'waiting-body', argument, graph }
          if (['suspended-local-program', 'staged-local-program', 'branch-local-program', 'join-branch-local-program', 'loop-local-program', 'loop-finally-program', 'cleanup-local-program', 'return-cleanup-program', 'catch-return-program', 'catch-finally-program', 'nested-handler-program', 'nested-finally-program'].includes(body.delta?.[0])) {
            frame.retained = initializeClosureLocal(body.delta, argument)
            frame.local = body.delta[3]
            signals.push({ kind: 'initialize-closure-local', module: url, closure: src, local: frame.local, value: frame.retained })
          }
          if (stagedClosure) frame.occurrence = 1
          if (stagedClosure?.sites) frame.site = 1
          if (stagedClosure?.iterationCallable) {
            frame.retained = argument
            frame.local = stagedClosure.delta[5]
            frame.nested = allocateIterationCallable(frame, url, 0)
          }
          if (stagedClosure?.iterationPair) {
            const slots = stagedClosure.delta.slice(4)
            const shared = graph.family === 'iteration-shared-call' ? { name: stagedClosure.delta[3], value: 0 } : undefined
            frame.nestedPair = slots.map((name, index) => {
              const slot = allocateIterationCallable(frame, url, index, name, shared)
              if (shared) shared.value++
              return slot
            })
          }
          if (stagedClosure?.nestedHandlers) frame.handlers = closureHandlerStack(stagedClosure.delta)
          if (stagedClosure?.loopFinally) { frame.handlers = loopClosureHandlerStack(stagedClosure.delta); frame.iteration = 1; if (stagedClosure.continuation.outerLoop) frame.outerIteration = 1 }
          asyncFrames.set(url, frame)
          phase(url, 'paused')
          if (parallelAsyncClosures || stagedClosure) {
            assert(namespaceAwaitOwners.includes(url) && !suspendedNamespace.has(url), 'Invalid parallel async closure owner')
            suspendedNamespace.set(url, 1)
            signals.push({ kind: 'suspended-async-closure', module: url, closure: src, occurrence: 1, ...(frame.site ? { site: frame.site } : {}) })
          } else enqueue({ kind: 'resume-async-closure', url, fulfilled: body.awaitedOutcome === 1 })
          return
        }
        if(intrinsicBranchMode&&tag==='promise-await'){
          phase(url,'intrinsic-import-await')
          enqueue({kind:'intrinsic-import-resume',url})
          return
        }
        if(intrinsicBranchMode&&tag==='module-source-error'){
          // Only a private cached Error identity can be observed in this profile.
          if(!evaluationErrors.has(url))evaluationErrors.set(url,createOpaqueErrorIdentity())
          signals.push({kind:'intrinsic-import-source-error',module:url,message:dest})
          phase(url,'SourceThrow')
          return
        }
        if (tag === 'pause') {
          phase(url, 'paused')
          if (namespaceReplies) {
            assert(namespaceAwaitOwners.includes(url) && !suspendedNamespace.has(url), 'Invalid namespace suspension owner')
            suspendedNamespace.set(url, 1)
            signals.push({ kind: 'suspended-namespace-await', module: url, occurrence: 1 })
          } else if (joinTarget) enqueue({ kind: 'fixture-delivery', url })
          else enqueue({ kind: 'pause', url, fulfilled: dest })
          return
        }
        if (tag === 'deferred-import-join') {
          join = { url, target: src, requests: dest.map((alias) => ({ alias, state: 'pending' })) }
          phase(url, 'import-wait')
          start(src)
          return
        }
        if (tag === 'deferred-import' || tag === 'deferred-import-catch' || tag === 'deferred-import-catch-bound') {
          // Existence is checked only when this instruction runs. Keep
          // the next program counter, but resume through the same job queue
          // rather than continuing the importer inside target evaluation.
          phase(url, 'import-wait')
          if (branchMode) {
            branchContinuations.set(url, { url, alias: dest, target: src, state: 'pending' })
            if(sharedDeferred ? !requestedIntrinsicRoots.has(src) : branchContinuations.size===1){
              if(sharedDeferred)requestedIntrinsicRoots.add(src)
              enqueue({kind:'import-start',url:src})
            }
            return
          }
          waitingImport = { url, alias: dest, target: src, ...(tag === 'deferred-import-catch' ? { catches: true } : {}) }
          if (modules.has(src)) {
            if (envelope.format === linkedDynamicBlockedFormat) enqueue({ kind: 'import-start', url: src })
            else start(src)
          }
          return
        } else if (tag === 'owned-record-def') {
          const cell = cells.get(dest)
          if (src === 'empty') { cell.ready = true; cell.value = ownedHeap.make() }
        } else if (tag === 'owned-async-instance') {
          const controller=createOwnedQueuedAsyncGenerator(cells.get(src).ownedAsyncGenerator,argument,{
            multipleTapes:envelope.format===linkedOwnedQueuedAsyncTapesFormat,
            enqueue:reaction=>enqueue({kind:'owned-queued-async-turn',url,instance:dest,reaction}),
            observe:value=>{
              trace.push([url,value])
              signals.push({kind:'observe',module:url,value:scalar(value)})
            },
            signal:(reaction,status,request,depth)=>signals.push({kind:'owned-queued-async-control',module:url,cell:dest,
              reaction,status,request,depth}),
            settled:(ticket,result)=>{
              queuedAsyncResults.set(ticket,result)
              signals.push({kind:'owned-queued-async-settled',module:url,ticket,done:result.done,value:scalar(result.value)})
              if(queuedAsyncAwaiters.get(url)?.ticket===ticket)enqueue({kind:'owned-queued-async-consumer',url,ticket})
            },
          })
          queuedAsyncGenerators.set(dest,controller)
          cells.get(dest).ready=true
        } else if(tag==='owned-async-request'){
          queuedAsyncGenerators.get(src).submit(dest,argument,m.steps[state.pc-1][4])
          cells.get(dest).ready=true
        } else if(tag==='owned-async-await'){
          queuedAsyncAwaiters.set(url,{ticket:src,result:dest})
          phase(url,'owned-queued-async-wait')
          if(queuedAsyncResults.has(src))enqueue({kind:'owned-queued-async-consumer',url,ticket:src})
          return
        } else if (tag === 'owned-async-generator-def') {
          // The source function is hoisted and has no evaluation effects.
        } else if (tag === 'owned-async-pulse') {
          enqueue({kind:'owned-async-pulse',url,site:state.pc-1,index:0})
        } else if(tag==='owned-async-iterator-loop'){
          const observe=value=>{trace.push([url,value]);signals.push({kind:'observe',module:url,value:scalar(value)})}
          const loop=createOwnedAsyncIteratorLoop(iteratorPlans.get(dest),{
            fromSync:ownedComposition.asyncFromSync===true,
            valueClose:completion=>signals.push({kind:'owned-async-from-sync-value-close',module:url,cell:dest,value:completion.value}),
            enqueue:reaction=>enqueue({kind:'owned-async-generator-turn',url,reaction}),
            observe,
            signal:reaction=>signals.push({kind:'owned-async-iterator-turn',module:url,cell:dest,...reaction}),
            effect:method=>signals.push({kind:'owned-async-iterator-call',module:url,cell:dest,method}),
            body:value=>runOwnedForOfBody({observe,evaluate:v=>evalOperand(url,v),
              writeScalar:(cell,value)=>initializeScalar(url,cell,value,'write')},src,value),
            close:(pending,selected)=>signals.push({kind:'owned-async-iterator-close',module:url,cell:dest,pending:pending.kind,
              selected:selected.kind,...(selected.value===undefined?{}:{value:selected.value})}),
            complete:completion=>{
              ownedAsyncLoops.delete(url)
              if(completion.kind==='throw'){
                asyncIteratorFailure=completion
                signals.push({kind:'owned-async-iterator-throw',module:url,completion})
                phase(url,'SourceThrow')
              }else evaluate(url)
            },
          })
          ownedAsyncLoops.set(url,loop)
          phase(url,'owned-async-generator-wait')
          loop.start()
          return
        } else if (tag === 'owned-for-await') {
          const [, id, input] = dest
          const observe = value => {
            trace.push([url,value===undefined?scalar(value):value])
            signals.push({kind:'observe',module:url,value:scalar(value)})
          }
          const loop=createOwnedAsyncLoop(cells.get(id).ownedAsyncGenerator,input,{
            enqueue: reaction=>enqueue({kind:'owned-async-generator-turn',url,reaction}),
            observe,
            signal: (reaction,status)=>signals.push({kind:'owned-async-generator-turn',module:url,cell:id,reaction,status}),
            body: value=>runOwnedForOfBody({observe,evaluate:v=>v[0]==='owned-undefined'?undefined:evalOperand(url,v)},src,value),
            complete: completion=>{
              ownedAsyncLoops.delete(url)
              if(completion.kind==='throw'){
                signals.push({kind:'owned-async-generator-body-throw',module:url,completion})
                phase(url,'SourceThrow')
              }else evaluate(url)
            },
          })
          ownedAsyncLoops.set(url,loop)
          phase(url,'owned-async-generator-wait')
          loop.start()
          return
        } else if (tag === 'owned-generator-instance') {
          const controller = openOwnedGeneratorIterator(cells.get(src).ownedGenerator,argument,{
            observe: value => {
              trace.push([url, value === undefined ? scalar(value) : value])
              signals.push({kind:'observe',module:url,value:scalar(value)})
            },
            effect: (method, frame, previous) => signals.push({kind:'owned-generator-control',module:url,cell:dest,
              method,status:frame.status,pc:frame.pc,...(previous ? {previous} : {})}),
          })
          generatorInstances.set(dest,controller)
          cells.get(dest).ready=true
        } else if (tag === 'owned-generator-request') {
          const request = m.steps[state.pc-1]
          const result = generatorInstances.get(src).request(argument,request[4])
          if (result.kind==='throw') {
            const token=Object.freeze(result)
            synchronousThrows.add(token)
            throw token
          }
          generatorResults.set(dest,result)
          cells.get(dest).ready=true
          signals.push({kind:'owned-generator-result',module:url,cell:dest,instance:src,
            done:result.done,value:scalar(result.value)})
        } else if (tag === 'owned-generator-def') {
          // Declaration was linked and hoisted before module execution.
        } else if (tag === 'owned-iterator-def' || tag==='owned-async-iterator-def') {
          iteratorPlans.set(dest, src)
          cells.get(dest).ready = true
        } else if (tag === 'owned-for-of') {
          const observe = value => {
            trace.push([url, value === undefined ? scalar(value) : value])
            signals.push({kind: 'observe', module: url, value: scalar(value)})
          }
          const generatorCall = Array.isArray(dest), iterCell = generatorCall ? dest[1] : dest
          const cursor = generatorCall ? openOwnedGeneratorIterator(cells.get(iterCell).ownedGenerator,dest[2],{observe,
            effect: (method, frame, previous) => signals.push({kind:'owned-generator-control',module:url,cell:iterCell,
              method,status:frame.status,pc:frame.pc,...(previous ? {previous} : {})})}) :
            iteratorPlans.has(dest) ? openOwnedIterator(iteratorPlans.get(dest), { observe,
              effect: method => signals.push({kind:'owned-iterator-call',module:url,cell:dest,method}) }) :
            ownedHeap.openArrayCursor(read(dest))
          const result = runOwnedForOf({
            cursor, limit: ownedArrayBound, observe,
            asAbrupt: cursor.close ? error => error instanceof TypeError && ownedDescriptorRefusal(error.message) ?
              throwCompletion({reason:'TypeError',origin:{kind:'owned-array-set'}}) : undefined : undefined,
            evaluate: v => v[0] === 'owned-undefined' ? undefined : evalOperand(url, v),
            set: (id, key, evaluateRhs) => {
              const receiver = read(id), resolved = evaluatedOwnedKey(key)
              storeOwnedScalar(url, id, receiver, resolved, evaluateRhs())
            },
            pushIteration: (index, value) => signals.push({kind: 'owned-for-of-next', module: url, cell: iterCell, index, value: scalar(value)}),
          }, src)
          if (result?.kind === 'throw') {
            const token = Object.freeze(result)
            synchronousThrows.add(token)
            throw token
          }
          signals.push({kind: 'owned-for-of-complete', module: url, cell: dest, result})
        } else if (tag === 'owned-array-bind') {
          const cursor = ownedHeap.openArrayCursor(read(dest))
          for (const [kind, id, initializer] of src) {
            if (kind === 'rest') {
              const values = cursor.rest(), cell = cells.get(id)
              cell.value = ownedHeap.makeArray(values.map(ownedHeap.encodeArrayValue))
              cell.ready = true
              signals.push({kind: 'owned-array-allocation', module: url, cell: id, length: values.length})
              continue
            }
            const next = cursor.next()
            if (kind === 'elision') continue
            const value = kind === 'default' ? withUndefinedBindingDefault(next.value, () => {
              const result = initializer[0] === 'prior-number-add' ?
                addOwnedNumbers(read(initializer[1]), initializer[2]) : initializer[1]
              signals.push({kind: 'owned-array-binding-default', module: url, cell: id, exhausted: next.done, value: scalar(result)})
              return result
            }) : next.value
            initializeScalar(url, id, value)
          }
        } else if(tag==='owned-loop-symbol-def'||tag==='owned-loop-symbol-table'){
          const cell=cells.get(dest)
          if(tag==='owned-loop-symbol-def')cell.value=ownedSymbolCompletions.define(dest,src)
          else{
            cell.value=ownedHeap.make()
            for(const [symbol,value] of src)ownedHeap.assignScalar(cell.value,ownedSymbolCompletions.get(['owned-throw-symbol-ref',symbol]),value,false)
          }
          cell.ready=true
        } else if(tag==='owned-loop-record-def'){
          const cell=cells.get(dest)
          cell.value=ownedRecordCompletions.define(dest,src)
          cell.ready=true
        } else if(tag==='owned-loop-error-def'){
          const cell=cells.get(dest)
          cell.value=ownedErrors.define(dest,src)
          cell.ready=true
        } else if(tag==='owned-loop-array-read'){
          initializeScalar(url,dest,ownedHeap.read(read(src),String(argument)))
        } else if(tag==='owned-cursor-open'){
          const receiver=read(src)
          privateArrayCursors.set(dest,{cursor:ownedHeap.openArrayCursor(receiver),array:src})
          signals.push({kind:'owned-cursor-open',module:url,cell:dest,array:src})
        } else if(tag==='owned-cursor-next'){
          const frame=privateArrayCursors.get(src),index=frame?.cursor.position(),next=frame?.cursor.next()
          assert(next&&!next.done&&typeof next.value==='number','Invalid bounded cursor continuation')
          signals.push({kind:'owned-cursor-next',module:url,cell:src,array:frame.array,index,value:scalar(next.value)})
          initializeScalar(url,dest,next.value)
        } else if(tag==='owned-cursor-set'){
          storeOwnedScalar(url,dest,read(dest),String(src),evalOperand(url,argument))
        } else if (tag === 'owned-array-def') {
          const cell = cells.get(dest)
          const elements = ![ linkedOwnedClassArrayCompositionFormat, linkedOwnedLocalClassArrayCompositionFormat, linkedOwnedIntrinsicClassArrayCompositionFormat, linkedOwnedMultiResumeClassArrayFormat, linkedOwnedResumableClassArrayFormat, linkedOwnedImportedConstructorFormat, linkedOwnedRecordArraySpreadFormat, linkedOwnedRecordArrayDefaultsFormat, linkedOwnedRecordArrayBindingFormat, linkedOwnedArrayForOfFormat, linkedOwnedIteratorFormat, linkedOwnedGeneratorIteratorFormat, linkedOwnedGeneratorDirectFormat, linkedOwnedAsyncGeneratorFormat, linkedOwnedAsyncCompletionFormat, linkedOwnedQueuedAsyncFormat, linkedOwnedQueuedAsyncTapesFormat].includes(envelope.format) ? src : src.flatMap(el =>
            el[0] === 'owned-array-spread' ? expandArray(url, el[1]).map(ownedHeap.encodeArrayValue) : [el])
          cell.value = ownedHeap.makeArray(elements)
          cell.ready = true
          signals.push({ kind: 'owned-array-allocation', module: url, cell: dest, length: elements.length })
        } else if (tag === 'owned-integrity') {
          const updates = ownedHeap.setIntegrity(read(dest), src)
          signals.push({ kind: 'owned-integrity', module: url, cell: dest, operation: src, extensible: false, updated: updates.length })
        } else if (tag === 'owned-define-data') {
          applyOwnedDefinition(url, dest, src, argument)
        } else if (tag === 'owned-delete-data') {
          const key = evaluatedOwnedKey(src)
          const present = ownedHeap.deleteOwnData(read(dest), key)
          signals.push({ kind: 'owned-data-delete', module: url, cell: dest, present })
        } else if (tag === 'owned-symbol-def' || tag === 'owned-symbol-alias') {
          const cell = cells.get(dest)
          cell.value = tag === 'owned-symbol-def' ? propertyKeys.symbol(src) : read(src)
          cell.ready = true
          signals.push({ kind: 'owned-key-binding', module: url, cell: dest, key: propertyKeys.journal(cell.value) })
        } else if (tag === 'owned-class-def' || tag === 'owned-private-class-def') {
          const cell = cells.get(dest), prototype = ownedHeap.make(), protoId = ownedClassPrototypeKey(dest)
          const privateName = m.steps[state.pc - 1][4] ?? null
          const brand = privateName ? ownedHeap.createBrand(dest, privateName) : undefined
          for (const [key, body] of argument) ownedHeap.installMethod(prototype, key,
            ownedHeap.makeCallable(body, protoId + ':' + key, undefined, brand))
          ownedClassesRuntime.set(dest, { body: src, prototype, brand, privateName })
          cell.ready = true
          signals.push({ kind: 'owned-class-define', module: url, cell: dest, prototype: ownedHeap.idOf(prototype) })
        } else if (tag === 'owned-derived-class-def' || tag === 'owned-derived-private-class-def') {
          const cell = cells.get(dest), base = ownedClassesRuntime.get(src), prototype = ownedHeap.make(base.prototype)
          const protoId = ownedClassPrototypeKey(dest), methods = m.steps[state.pc - 1][4], privateName = m.steps[state.pc - 1][5] ?? null
          const brand = privateName ? ownedHeap.createBrand(dest, privateName) : undefined
          for (const [key, body] of methods) ownedHeap.installMethod(prototype, key, ownedHeap.makeCallable(body, protoId + ':' + key,
            [linkedOwnedRecordSuperFormat, linkedOwnedRecordDerivedPrivateFormat].includes(envelope.format) ? prototype : undefined, brand))
          ownedClassesRuntime.set(dest, { base: src, body: argument, prototype, brand, privateName })
          cell.ready = true
          signals.push({ kind: 'owned-class-define', module: url, cell: dest, prototype: ownedHeap.idOf(prototype), base: src })
        } else if (tag === 'owned-class-construct') {
          const plan = ownedClassesRuntime.get(src)
          let receiver
          const actual=Array.isArray(argument)?evalOperand(url,argument):argument
          assert(validOwnedScalarLiteral(['number',actual]),'Invalid resolved Construct scalar')
          if (!plan.base) receiver = constructBase(url, dest, src, actual, src)
          else {
            signals.push({ kind: 'owned-derived-enter', module: url, cell: dest, class: src, thisState: 'uninitialized' })
            for (const [op, body] of plan.body) {
              if (op === 'super') {
                const input = runOwnedSuperArgument(body, 'super:' + src, argument)
                receiver = constructBase(url, dest, plan.base, input, src)
                signals.push({ kind: 'owned-derived-this-bind', module: url, class: src, receiver: ownedHeap.idOf(receiver) })
                if (plan.brand) ownedHeap.installPrivate(receiver, plan.brand)
              } else {
                if (receiver === undefined) {
                  signals.push({ kind: 'owned-derived-this-error', module: url, class: src, error: 'ReferenceError' })
                  throw new ReferenceError('TDZ')
                }
                runConstructorBody(url, src, receiver, body, argument, plan.brand, plan.privateName)
              }
            }
          }
          const cell = cells.get(dest)
          cell.ready = true
          cell.value = receiver
          signals.push({ kind: 'owned-constructor-bind', module: url, cell: dest, receiver: ownedHeap.idOf(receiver) })
        } else if (tag === 'owned-set-effect') {
          evalOperand(url, dest)
        } else if (tag === 'owned-setter-install') {
          const receiver = read(dest)
          ownedHeap.installSetter(receiver, src, m.steps[state.pc - 1][3])
          signals.push({ kind: 'owned-setter-install', module: url, cell: dest, key: String(src), holder: ownedHeap.idOf(receiver) })
        } else if (tag === 'owned-accessor-install') {
          const receiver = read(dest)
          ownedHeap.installGetter(receiver, src, m.steps[state.pc - 1][3])
          signals.push({ kind: 'owned-getter-install', module: url, cell: dest, key: String(src), holder: ownedHeap.idOf(receiver) })
        } else if (tag === 'owned-method-install') {
          const receiver = read(dest), target = read(m.steps[state.pc - 1][3])
          const key = evaluatedOwnedKey(src)
          ownedHeap.installMethod(receiver, key, target)
          signals.push({ kind: 'owned-method-install', module: url, cell: dest, key: propertyKeys.journal(key),
            receiver: ownedHeap.idOf(receiver), target: ownedHeap.idOf(target) })
        } else if (tag === 'owned-method-extract') {
          const cell = cells.get(dest)
          const receiver = read(src), key = evaluatedOwnedKey(m.steps[state.pc - 1][3])
          cell.value = ownedHeap.methodRef(receiver, key)
          cell.ready = true
          signals.push({ kind: 'owned-method-extract', module: url, cell: dest, key: propertyKeys.journal(key), target: ownedHeap.idOf(cell.value) })
        } else if (tag === 'owned-record-prototype') {
          const cell = cells.get(dest), proto = read(src)
          cell.value = ownedHeap.make(proto)
          cell.ready = true
          signals.push({ kind: 'owned-prototype-create', module: url, cell: dest,
            object: ownedHeap.idOf(cell.value), prototype: ownedHeap.idOf(proto) })
        } else if (tag === 'owned-record-alias') {
          const cell = cells.get(dest)
          cell.value = read(src)
          cell.ready = true
        } else if (tag === 'owned-record-iife') {
          const cell = cells.get(dest)
          if (src === 'ensure' && cell.value === undefined) cell.value = ownedHeap.make()
          const body = m.steps[state.pc - 1][3]
          ownedHeap.execute(read(dest), body, value => {
            trace.push([url, value === undefined ? scalar(value) : value])
            signals.push({ kind: 'observe', module: url, value: scalar(value) })
          }, (key, value, path, child) => signals.push({ kind: 'owned-record-write', module: url, cell: dest, key,
            ...(path.length ? { path } : {}), value: child ?? scalar(value) }), [linkedOwnedRecordNestedFormat, linkedOwnedRecordCallableFormat, linkedOwnedRecordOrdinaryFormat, linkedOwnedRecordMethodFormat, linkedOwnedRecordArgumentFormat, linkedOwnedRecordPrototypeFormat, linkedOwnedRecordAccessorFormat, linkedOwnedRecordSetterFormat, linkedOwnedRecordUpdateFormat, linkedOwnedRecordClassFormat, linkedOwnedClassArrayCompositionFormat, linkedOwnedLocalClassArrayCompositionFormat, linkedOwnedIntrinsicClassArrayCompositionFormat, linkedOwnedMultiResumeClassArrayFormat, linkedOwnedResumableClassArrayFormat, linkedOwnedImportedConstructorFormat, linkedOwnedRecordDerivedFormat, linkedOwnedRecordSuperFormat, linkedOwnedRecordPrivateFormat, linkedOwnedRecordDerivedPrivateFormat, linkedOwnedRecordKeyFormat, linkedOwnedRecordOwnKeysFormat, linkedOwnedRecordDescriptorFormat, linkedOwnedRecordIntegrityFormat, linkedOwnedRecordArrayFormat, linkedOwnedRecordArraySpreadFormat, linkedOwnedRecordArrayDefaultsFormat, linkedOwnedRecordArrayBindingFormat, linkedOwnedArrayForOfFormat, linkedOwnedIteratorFormat, linkedOwnedGeneratorIteratorFormat, linkedOwnedGeneratorDirectFormat, linkedOwnedAsyncGeneratorFormat, linkedOwnedAsyncCompletionFormat, linkedOwnedQueuedAsyncFormat, linkedOwnedQueuedAsyncTapesFormat].includes(envelope.format))
        } else if (tag === 'observe') {
          const value = evalOperand(url, dest)
          trace.push([url, value === undefined && (namespaceOrdinaryUndefinedUsed || [linkedOwnedRecordFormat, linkedOwnedRecordAliasFormat, linkedOwnedRecordNestedFormat, linkedOwnedRecordCallableFormat, linkedOwnedRecordOrdinaryFormat, linkedOwnedRecordMethodFormat, linkedOwnedRecordArgumentFormat, linkedOwnedRecordPrototypeFormat, linkedOwnedRecordAccessorFormat, linkedOwnedRecordSetterFormat, linkedOwnedRecordUpdateFormat, linkedOwnedRecordClassFormat, linkedOwnedClassArrayCompositionFormat, linkedOwnedLocalClassArrayCompositionFormat, linkedOwnedIntrinsicClassArrayCompositionFormat, linkedOwnedMultiResumeClassArrayFormat, linkedOwnedResumableClassArrayFormat, linkedOwnedImportedConstructorFormat, linkedOwnedRecordDerivedFormat, linkedOwnedRecordSuperFormat, linkedOwnedRecordPrivateFormat, linkedOwnedRecordDerivedPrivateFormat, linkedOwnedRecordKeyFormat, linkedOwnedRecordOwnKeysFormat, linkedOwnedRecordDescriptorFormat, linkedOwnedRecordIntegrityFormat, linkedOwnedRecordArrayFormat, linkedOwnedRecordArraySpreadFormat, linkedOwnedRecordArrayDefaultsFormat, linkedOwnedRecordArrayBindingFormat, linkedOwnedArrayForOfFormat, linkedOwnedIteratorFormat, linkedOwnedGeneratorIteratorFormat, linkedOwnedGeneratorDirectFormat, linkedOwnedAsyncGeneratorFormat, linkedOwnedAsyncCompletionFormat, linkedOwnedQueuedAsyncFormat, linkedOwnedQueuedAsyncTapesFormat].includes(envelope.format)) || typeof value === 'bigint' && namespaceOrdinaryBigIntUsed ? scalar(value) : value])
          signals.push({ kind: 'observe', module: url, value: scalar(value) })
        }
        else {
          const next = evalOperand(url, src)
          if (tag === 'write') read(dest)
          initializeScalar(url, dest, next, tag)
        }
      }
      if(instructionLimit===Infinity)phase(url, 'ok')
    } catch (error) {
      if ([linkedOwnedRecordDescriptorFormat, linkedOwnedRecordIntegrityFormat, linkedOwnedRecordArrayFormat, linkedOwnedRecordArraySpreadFormat, linkedOwnedRecordArrayDefaultsFormat, linkedOwnedRecordArrayBindingFormat, linkedOwnedArrayForOfFormat, linkedOwnedIteratorFormat, linkedOwnedGeneratorIteratorFormat, linkedOwnedGeneratorDirectFormat, linkedOwnedAsyncGeneratorFormat, linkedOwnedAsyncCompletionFormat, linkedOwnedQueuedAsyncFormat, linkedOwnedQueuedAsyncTapesFormat].includes(envelope.format) && error instanceof TypeError &&
        ownedDescriptorRefusal(error.message)) {
        signals.push({ kind: 'owned-data-descriptor-error', module: url, error: 'TypeError', reason: error.message })
        phase(url, 'SourceThrow')
        return
      }
      if ([linkedOwnedRecordPrivateFormat, linkedOwnedRecordDerivedPrivateFormat].includes(envelope.format) && error instanceof TypeError && error.message === 'Owned private brand mismatch') {
        signals.push({ kind: 'owned-private-throw', module: url, error: 'TypeError' })
        phase(url, 'SourceThrow')
        return
      }
      if (error && typeof error === 'object' && ownedConstructorThrows.has(error)) {
        signals.push({ kind: 'owned-constructor-throw', module: url, completion: error })
        phase(url, 'SourceThrow')
        return
      }
      if (error && typeof error === 'object' && ownedSetterThrows.has(error)) {
        signals.push({ kind: 'owned-setter-throw', module: url, completion: error })
        phase(url, 'SourceThrow')
        return
      }
      if (error && typeof error === 'object' && ownedAccessorThrows.has(error)) {
        signals.push({ kind: 'owned-getter-throw', module: url, completion: error })
        phase(url, 'SourceThrow')
        return
      }
      if ([linkedOwnedRecordAccessorFormat, linkedOwnedRecordSetterFormat, linkedOwnedRecordUpdateFormat, linkedOwnedRecordClassFormat, linkedOwnedClassArrayCompositionFormat, linkedOwnedLocalClassArrayCompositionFormat, linkedOwnedIntrinsicClassArrayCompositionFormat, linkedOwnedMultiResumeClassArrayFormat, linkedOwnedResumableClassArrayFormat, linkedOwnedImportedConstructorFormat, linkedOwnedRecordDerivedFormat, linkedOwnedRecordSuperFormat, linkedOwnedRecordPrivateFormat, linkedOwnedRecordDerivedPrivateFormat, linkedOwnedRecordKeyFormat, linkedOwnedRecordOwnKeysFormat, linkedOwnedRecordDescriptorFormat, linkedOwnedRecordIntegrityFormat, linkedOwnedRecordArrayFormat, linkedOwnedRecordArraySpreadFormat, linkedOwnedRecordArrayDefaultsFormat, linkedOwnedRecordArrayBindingFormat, linkedOwnedArrayForOfFormat, linkedOwnedIteratorFormat, linkedOwnedGeneratorIteratorFormat, linkedOwnedGeneratorDirectFormat, linkedOwnedAsyncGeneratorFormat, linkedOwnedAsyncCompletionFormat, linkedOwnedQueuedAsyncFormat, linkedOwnedQueuedAsyncTapesFormat].includes(envelope.format) && error instanceof TypeError && error.message === 'Owned getter has no setter') {
        signals.push({ kind: 'owned-getter-write-throw', module: url, error: 'TypeError' })
        phase(url, 'SourceThrow')
        return
      }
      if (error && typeof error === 'object' && ownedMemberThrows.has(error)) {
        signals.push({ kind: 'owned-method-throw', module: url, error: error.error, reason: error.reason,
          ...(error.origin === 'argument-GetValue' ? { completion: error } : {}) })
        phase(url, 'SourceThrow')
        return
      }
      if (error && typeof error === 'object' && synchronousThrows.has(error)) {
        signals.push({ kind: 'uncaught-synchronous-throw', module: url, completion: error })
        phase(url, error.reason === 'reference' ? 'ReferenceError' : 'SourceThrow')
        return
      }
      if ([linkedOwnedRecordMethodFormat, linkedOwnedRecordArgumentFormat, linkedOwnedRecordPrototypeFormat, linkedOwnedRecordAccessorFormat, linkedOwnedRecordSetterFormat, linkedOwnedRecordUpdateFormat, linkedOwnedRecordClassFormat, linkedOwnedClassArrayCompositionFormat, linkedOwnedLocalClassArrayCompositionFormat, linkedOwnedIntrinsicClassArrayCompositionFormat, linkedOwnedMultiResumeClassArrayFormat, linkedOwnedResumableClassArrayFormat, linkedOwnedImportedConstructorFormat, linkedOwnedRecordDerivedFormat, linkedOwnedRecordSuperFormat, linkedOwnedRecordPrivateFormat, linkedOwnedRecordDerivedPrivateFormat, linkedOwnedRecordKeyFormat, linkedOwnedRecordOwnKeysFormat, linkedOwnedRecordDescriptorFormat, linkedOwnedRecordIntegrityFormat, linkedOwnedRecordArrayFormat, linkedOwnedRecordArraySpreadFormat, linkedOwnedRecordArrayDefaultsFormat, linkedOwnedRecordArrayBindingFormat, linkedOwnedArrayForOfFormat, linkedOwnedIteratorFormat, linkedOwnedGeneratorIteratorFormat, linkedOwnedGeneratorDirectFormat, linkedOwnedAsyncGeneratorFormat, linkedOwnedAsyncCompletionFormat, linkedOwnedQueuedAsyncFormat, linkedOwnedQueuedAsyncTapesFormat].includes(envelope.format) && error instanceof TypeError &&
          ['Missing owned method receiver', 'Owned member is not callable'].includes(error.message)) {
        signals.push({ kind: 'owned-method-throw', module: url, error: 'TypeError', reason: error.message })
        phase(url, 'SourceThrow')
        return
      }
      if (envelope.format === linkedOwnedRecordFormat && error instanceof TypeError && ['Invalid owned record reference', 'Invalid owned record key'].includes(error.message)) { phase(url, 'SourceThrow'); return }
      if (!(error instanceof ReferenceError) || error.message !== 'TDZ') throw error
      phase(url, 'ReferenceError')
    } finally { accessorModule = oldAccessorModule }
  }
  function ready(url) {
    const state = states.get(url)
    if (state.phase !== 'waiting') return false
    const statuses = scheduled.get(url).map((dep) => states.get(dep).phase)
    const failed = statuses.find((s) => s === 'ReferenceError' || s === 'FixtureRejection' || s === 'SourceThrow')
    if (failed) { phase(url, failed); return true }
    if (statuses.every((s) => s === 'ok')) { evaluate(url); return true }
    return false
  }
  function start(url) {
    const state = states.get(url)
    if (state.phase !== 'unstarted') return
    if(url===(staticIntrinsicProvider?.module??deferredIntrinsicDag?.eagerRoot)){advanceIntrinsicSubtree(url,true);return}
    state.dfsIndex = dfs++
    phase(url, 'starting')
    for (const dep of scheduled.get(url)) {
      start(dep)
      if (states.get(dep).phase === 'ReferenceError') { phase(url, 'ReferenceError'); return }
    }
    phase(url, 'waiting')
    if (!ready(url)) waits.set(sequence++, url)
  }
  let intrinsicSubtree=null, intrinsicDfsBase, intrinsicSubtreeSettled=false
  let primaryIntrinsicRoot, intrinsicPumpQueued=false
  const privateArrayCursors=new Map()
  let privateForOfFrame
  let ownedSuspension
  function executeOwnedInstruction(id,index,rejected,resumedSite){
    const state=states.get(id)
    assert(id===entry&&state.pc===index, 'Invalid resumed owned module instruction')
    const instruction=modules.get(id).m.steps[index]
    if(instruction[0]==='owned-array-for-await-body'||instruction[0]==='owned-iterator-for-await-body'){
      const [,array,body,limit,cleanup,reactionLimit,innerCleanup,catchBody]=instruction
      const observe=value=>{trace.push([id,value]);signals.push({kind:'observe',module:id,value:scalar(value)})}
      const custom=instruction[0]==='owned-iterator-for-await-body'
      privateForOfFrame??={cursor:custom?openResumableIterator(iteratorPlans.get(array),{observe,
        effect:method=>signals.push({kind:'owned-iterator-call',module:id,cell:array,method})}):ownedHeap.openArrayCursor(read(array)),pc:null,array}
      const frame=privateForOfFrame
      assert(frame.array===array,'Invalid owned loop receiver')
      const outcome=advanceOwnedResumableForOf(frame,{
        observe,
        writeScalar:(cell,value)=>initializeScalar(id,cell,value,'write'),
        pushIteratorClose:(pending,selected)=>signals.push({kind:'owned-iterator-close',module:id,cell:array,
          pending:pending.kind,selected:selected.kind,...(selected.value!==undefined?{value:selected.value}:{})}),
        symbolStore:ownedSymbolCompletions,
        readSymbolSlot:(owner,key)=>{
          assert(ownedComposition.ownedSymbolCompletionTables.includes(owner)&&ownedSymbolCompletions.has(key),'Invalid private Symbol slot')
          const data=ownedHeap.ownDataDescriptor(read(owner),key)
          assert(data&&typeof data.value==='number','Missing private Symbol slot')
          return data.value
        },
        recordStore:ownedRecordCompletions,errorStore:ownedErrors,mixedCompletion:ownedComposition?.mixedCompletion,exactCompletion:ownedComposition?.exactCompletion,
        evaluate:operand=>evalOperand(id,operand),
        set:(cell,key,rhs)=>storeOwnedScalar(id,cell,read(cell),key,rhs()),
        pushIteration:(index,value)=>signals.push({kind:'owned-for-of-next',module:id,cell:array,index,value:scalar(value)}),
        pushCatch:(origin,value)=>signals.push({kind:'owned-loop-catch',module:id,cell:array,index:frame.cursor.position()-1,
          region:'catch',origin,value:inspectOwnedError(value)}),
        pushCleanup:(pending,outcome,region)=>signals.push({kind:'owned-loop-finally',module:id,cell:array,index:frame.cursor.position()-1,
          pending:pending.kind,cleanup:outcome.kind,...(region?{region}:{}),...(outcome.origin?{cleanupSite:outcome.origin}:{})}),
      },body,limit,cleanup,rejected,reactionLimit!==undefined,innerCleanup,catchBody,resumedSite,custom)
      if(outcome.kind==='complete'){
        state.pc++
        privateForOfFrame=undefined
        signals.push({kind:'owned-for-of-complete',module:id,cell:array,result:outcome.completion})
      }else if(outcome.kind==='intrinsic-rejection'){
        privateForOfFrame=undefined
        if(outcome.origin)signals.push({kind:'owned-loop-propagate-rejection',module:id,origin:outcome.origin,value:ownedSymbolCompletionRef(outcome.scalar)?inspectOwnedError(ownedSymbolCompletions.get(outcome.scalar)):ownedRecordCompletionRef(outcome.scalar)?inspectOwnedError(ownedRecordCompletions.get(outcome.scalar)):ownedErrorReference(outcome.scalar)?inspectOwnedError(ownedErrors.get(outcome.scalar)):projectOwnedRejection(outcome.scalar)})
      }
      return outcome
    }
    evaluate(id,index+1)
    if(state.phase==='ReferenceError')return 'ReferenceError'
    assert(state.pc===index+1&&state.phase!=='SourceThrow','Invalid bounded owned module completion')
  }
  function advanceIntrinsicSubtree(target,starting=false){
    const eagerRoot=intrinsicGraph?.eagerRoot
    assert(sharedDeferred ? intrinsicGraph.targets.includes(target) : (intrinsicGraph?.target===target||eagerRoot===target),
      'Invalid intrinsic deferred subtree owner')
    if(starting)assert(states.get(target).phase==='unstarted'&&(!intrinsicSubtree||sharedDeferred||eagerRoot),'Repeated intrinsic subtree start')
    if(!intrinsicSubtree){
      assert(starting,'No owned intrinsic subtree job')
      primaryIntrinsicRoot=target
      intrinsicDfsBase=dfs
      intrinsicSubtree=createIntrinsicModuleEvaluation(target,intrinsicGraph.members.map(id=>modules.get(id).m),(id,index,_value,_lane,rejected,resumedSite)=>
        ownedResume?executeOwnedInstruction(id,index,rejected,resumedSite):executeLinkedScalarStep(modules.get(id).m.steps[index],id,cells,trace,signals,scalar),
        sharedDeferred?intrinsicGraph.targets.filter(id=>id!==target):eagerRoot?[intrinsicGraph.target]:[])
    }
    if(!starting)intrinsicPumpQueued=false
    const resumeOwner=ownedSuspension
    if(ownedResume&&resumeOwner){
      const next=intrinsicSubtree.snapshot().queue[0]
      assert(next?.kind==='resume'&&next.url===resumeOwner.module,'Inactive intrinsic owned suspension')
      if(resumeOwner.bodySite!==undefined){
        assert(next.continuationPc===resumeOwner.site&&next.occurrence===resumeOwner.occurrence,
          'Inactive intrinsic owned loop site')
        if(resumeOwner.phase)assert(next.subsite?.phase===resumeOwner.phase&&next.subsite?.bodySite===resumeOwner.bodySite&&next.subsite?.region===resumeOwner.region,'Inactive intrinsic owned cleanup subsite')
        if(!next.outcome&&ownedComposition.cleanupStatements===undefined&&!ownedComposition.customIterator)privateForOfFrame=undefined
      }
      ownedSuspension=undefined
      signals.push({kind:'resume-owned-module',...resumeOwner,fulfilled:next.outcome})
    }
    const reaction=intrinsicSubtree.step(undefined,starting&&target!==primaryIntrinsicRoot?target:undefined)
    assert(reaction,'No owned intrinsic subtree job')
    signals.push({kind:intrinsicSignalPrefix+'-step',module:target,job:reaction.job,transitions:reaction.transitions})
    const view=intrinsicSubtree.snapshot()
    if(ownedResume&&reaction.job.kind==='resume')
      assert(resumeOwner?.module===reaction.job.url,'Inactive intrinsic owned suspension')
    if(ownedResume&&(starting&&ownedComposition.loopIndex===undefined||view.queue[0]?.kind==='resume')){
      const record=view.records.find(r=>r.id===target)
      const occurrence=(resumeOwner?.occurrence??0)+1
      const loop=ownedComposition.loopIndex!==undefined
      const next=view.queue[0],site=loop?ownedComposition.loopIndex:ownedAwaitSites[occurrence-1]
      const inCleanup=!!privateForOfFrame?.finally
      const inCatch=!!privateForOfFrame?.catcher
      const phaseName=inCleanup?'cleanup':inCatch?'catch':'body'
      const region=ownedComposition.cleanupDepth||ownedComposition.catchStatements||ownedComposition.customIterator?(inCleanup?privateForOfFrame.finally.region:inCatch?'catch':'body'):undefined
      const bodySite=inCleanup?(region==='inner-cleanup'?ownedComposition.innerCleanupSite:ownedComposition.cleanupSite):inCatch?ownedComposition.catchSite:ownedComposition.bodySite
      assert(view.queue.length===1&&next.kind==='resume'&&next.url===target&&
        site!==undefined&&(loop?next.continuationPc===site&&next.occurrence===occurrence&&record.pc===site&&
          (inCleanup?privateForOfFrame.finally.pc:inCatch?privateForOfFrame.catcher.pc:privateForOfFrame?.pc)===bodySite+1&&
          (ownedComposition.cleanupSite===undefined&&!ownedComposition.customIterator||next.subsite?.phase===phaseName&&next.subsite?.bodySite===bodySite&&next.subsite?.region===region):
          record.pc===site+1&&(!resumeOwner||resumeOwner.site<site)),
        'Invalid intrinsic owned suspension')
      ownedSuspension={module:target,site,occurrence,...(loop?{bodySite,...(ownedComposition.cleanupSite===undefined&&!ownedComposition.customIterator?{}:{phase:phaseName}),...(region?{region}:{})}:{})}
      signals.push({kind:'suspend-owned-module',...ownedSuspension})
    }
    for(const record of view.records){
      const state=states.get(record.id)
      if(record.index!==null&&state.dfsIndex===null){
        state.dfsIndex=intrinsicDfsBase+record.index
        dfs=Math.max(dfs,state.dfsIndex+1)
      }
      state.pc=record.pc
      const next=record.phase==='new'?'unstarted':record.phase==='async'?
        record.pending?'waiting':staticIntrinsicProvider?'intrinsic-dependency-await':'intrinsic-import-await':record.phase==='PromiseRejection'?'SourceThrow':record.phase
      if(state.phase!==next)phase(record.id,next)
    }
    if(view.queue.length){
      if(!intrinsicPumpQueued){
        intrinsicPumpQueued=true
        enqueue({kind:intrinsicSignalPrefix+'-turn',url:primaryIntrinsicRoot})
      }
    } else if(sharedDeferred||eagerRoot) {
      const roots=view.records.filter(r=>sharedDeferred?intrinsicGraph.targets.includes(r.id):[eagerRoot,intrinsicGraph.target].includes(r.id))
      assert(roots.every(r=>['ok','ReferenceError','PromiseRejection'].includes(r.phase)),'Unsettled intrinsic import root')
      intrinsicSubtreeSettled=true
      for(const record of roots){
        if(record.failure)evaluationErrors.set(record.id,record.failure.value)
        signals.push({kind:intrinsicSignalPrefix+'-settled',module:record.id,status:record.phase,
          ...(record.failure?{origin:record.failure.origin,value:record.failure.value}:{})})
      }
    } else {
      const result=intrinsicSubtree.result()
      intrinsicSubtreeSettled=true
      if(result.status==='PromiseRejection')evaluationErrors.set(target,result.rejection)
      signals.push({kind:intrinsicSignalPrefix+'-settled',module:target,status:result.status,
        ...(result.rejectionOrigin?{origin:result.rejectionOrigin,value:result.rejection}:
          intrinsicGraph.component&&result.status==='ReferenceError'?
            {origin:result.records.find(r=>r.id===target).failure?.origin}: {})})
    }
  }
  function notifyImporter() {
    for (const request of branchContinuations.values()) {
      if(deferredIntrinsicDag&&!intrinsicSubtreeSettled)continue
      const outcome = states.get(request.target).phase
      if (request.state !== 'pending' || !(['ok', 'ReferenceError', 'FixtureRejection'].includes(outcome)||intrinsicBranchMode&&outcome==='SourceThrow')) continue
      request.state = 'queued'
      enqueue({ kind: 'import-complete', url: request.url, alias: request.alias, target: request.target,
        outcome, catches: true, branchOwned: true })
    }
    if (join) {
      const outcome = states.get(join.target).phase
      if (['ok', 'ReferenceError', 'FixtureRejection'].includes(outcome)) for (const request of join.requests) {
        if (request.state !== 'pending') continue
        request.state = 'queued'
        enqueue({ kind: 'import-complete', url: join.url, alias: request.alias, target: join.target, outcome, catches: true, joined: true })
      }
    }
    if (!waitingImport) return
    const { target } = waitingImport
    const outcome = states.get(target)?.phase ?? 'ModuleNotFound'
    if (outcome === 'ok' || outcome === 'ReferenceError' || outcome === 'FixtureRejection' || outcome === 'ModuleNotFound') {
      enqueue({ kind: 'import-complete', ...waitingImport, outcome })
      waitingImport = undefined
    }
  }
  function blockedWaitCycle() {
    if (envelope.format !== linkedDynamicBlockedFormat || pending.length ||
      !waitingImport || states.get(entry).phase !== 'import-wait') return null
    const seen = new Set(), target = waitingImport.target
    function waitPath(url) {
      if (url === entry) return []
      if (seen.has(url) || states.get(url).phase !== 'waiting') return null
      seen.add(url)
      for (const dep of scheduled.get(url)) {
        const path = waitPath(dep)
        if (path) return [{ kind: 'static-module', from: url, to: dep }, ...path]
      }
      return null
    }
    const path = waitPath(target)
    return path && [{ kind: 'await-import', from: entry, to: target }, ...path]
  }
  function snapshot() {
    return {
      format: linkedEvaluationRecordFormat,
      entry,
      step: stepIndex,
      modules: [...states].map(([url, state]) => ({
        url, status: state.phase, pc: state.pc, dfsIndex: state.dfsIndex, cycleRoot: cycleRoot.get(url),
        requested: [...modules.get(url).m.requests],
        scheduled: [...scheduled.get(url)],
        pendingDependencies: scheduled.get(url).filter((dep) =>
          !['ok', 'ReferenceError', 'FixtureRejection', 'SourceThrow', 'ModuleNotFound'].includes(states.get(dep).phase)).length,
      })),
      cells: [...cells].map(([id, cell]) => ({ id, mutable: cell.mutable,
        contents: cell.ready&&ownedComposition?.ownedSymbolCompletionTables?.includes(id)?{kind:'owned-symbol-table'}:cell.ready&&(ownedErrors?.has(cell.value)||ownedRecordCompletions?.has(cell.value)||ownedSymbolCompletions?.has(cell.value))?inspectOwnedError(cell.value) : (ownedComposition?.customIterator||ownedComposition?.asyncIterator)&&cell.ready&&cell.ownedRecord==='owned-iterable'?{kind:'owned-iterable'} : privateArrayCursors.has(id) ? {kind:'owned-array-cursor'} : cell.ready ? (cell.importIdentity ? {kind:'opaque-import-result'} : ['symbol', 'symbol-alias'].includes(cell.ownedRecord) ? propertyKeys.journal(cell.value) : cell.ownedRecord === 'class' ? { kind: 'owned-class' } : cell.callable ? { kind: 'default-callable' } : ownedHeap.isHandle(cell.value) ? { kind: cell.ownedCallable ? 'owned-callable-record' : ownedHeap.isArray(cell.value) ? 'owned-array' : 'owned-record', fields: ownedHeap.inspect(cell.value), ...(envelope.format === linkedOwnedRecordIntegrityFormat ?
          { extensible: ownedHeap.isExtensible(cell.value) } : {}) } : scalar(cell.value)) : { kind: 'uninitialized' } })),
      namespaces: [...namespaceTargets].map(([alias, module]) => ({ alias, module })),
      ...(envelope.format === linkedDynamicCatchFormat ? {
        caughtImports: [...caughtTargets].map(([alias, record]) => ({ alias, ...record })),
      } : {}),
      ...(namespaceAsyncClosureUsed ? { asyncClosureFrames: [...asyncFrames].map(([module, frame]) =>
        ({ module, closure: frame.cell, output: frame.dest, phase: frame.phase, ...(frame.occurrence ? { occurrence: frame.occurrence } : {}), ...(frame.site ? { site: frame.site } : {}), ...(frame.bodyCompletion ? { bodyCompletion: structuredClone(frame.bodyCompletion) } : {}),
          ...(frame.iteration ? { iteration: frame.iteration } : {}), ...(frame.outerIteration ? { outerIteration: frame.outerIteration } : {}), ...(stagedClosure?.nestedHandlers || stagedClosure?.loopFinally ? { handlers: frame.handlers.map(({ scope, kind }) => scope + '-' + kind) } : {}), ...(frame.argument === undefined ? {} : { argument: frame.argument }),
          ...(frame.nested ? { nested: { ...frame.nested.record } } : {}),
          ...(frame.nestedPair ? { nestedPair: frame.nestedPair.map(slot => ({ ...slot.record, ...(slot.sharedCell ? { value: slot.sharedCell.value, scope: 'function' } : {}) })) } : {}),
          ...(frame.retained === undefined ? {} : { local: { name: frame.local, value: frame.retained } }) })) } : {}),
      ...(activationInspections ? { capturedParameters: [...activationInspections].map(([closure, state]) => ({
        closure, factory: state.factory, parameter: state.activation.name, value: state.activation.value,
      })) } : {}),
      waiting: [...waits.values()],
      importContinuation: waitingImport ? { ...waitingImport } : null,
      ...(envelope.format === linkedDynamicBlockedFormat ? { blockedWaitCycle: blockedWaitCycle() } : {}),
      ...(namespaceReplies ? { suspendedAwaits: [...suspendedNamespace].map(([owner, occurrence]) => ({ owner, occurrence })),
        consumedFixtureReplies: namespaceReplyIndex } : {}),
      ...(ownedSuspension ? {ownedSuspension:{...ownedSuspension}} : {}),
      ...(ownedComposition?.asyncIterator&&ownedAsyncLoops.size?{asyncIterator:ownedAsyncLoops.get(entry).inspect()}:{}),
      ...(privateForOfFrame ? {ownedLoop:{array:privateForOfFrame.array,index:privateForOfFrame.cursor.position(),pc:privateForOfFrame.pc,...(privateForOfFrame.catcher?{catcher:structuredClone({...privateForOfFrame.catcher,bound:inspectOwnedError(privateForOfFrame.catcher.bound)})}:{}),...(privateForOfFrame.finally?{cleanup:{pc:privateForOfFrame.finally.pc,pending:structuredClone(inspectOwnedCompletion(privateForOfFrame.finally.pending)),...(ownedComposition.cleanupDepth||ownedComposition.catchStatements||ownedComposition.customIterator?{region:privateForOfFrame.finally.region}:{})}}:{})}} : {}),
      ...(privateArrayCursors.size ? {ownedCursors:[...privateArrayCursors].map(([cell,{array,cursor}])=>({cell,array,index:cursor.position()}))} : {}),
      ...(intrinsicSubtree ? {[staticIntrinsicProvider?'intrinsicDependency':'intrinsicImportDag']:intrinsicSubtree.snapshot()} : {}),
      ...(joinTarget ? {
        joinedImports: join ? structuredClone(join) : null,
        ...(branchMode ? { importerContinuations: [...branchContinuations.values()].map((record) => ({ ...record })) } : {}),
        caughtImports: [...caughtTargets].map(([alias, record]) => ({ alias, ...record })),
      } : {}),
      queue: pending.map((job) => ({ ...job })),
      observationCount: trace.length,
    }
  }
  function step() {
    let job = pending.shift()
    if (!job && namespaceReplies && namespaceReplyIndex < namespaceReplies.length) {
      const toDelivery = (reply) => ({ kind: 'deliver-namespace-fixture', url: reply.owner,
        occurrence: reply.occurrence, fulfilled: reply.fulfilled, ...(Object.hasOwn(reply, 'site') ? { site: reply.site } : {}), ...(Object.hasOwn(reply, 'value') ? { value: reply.value } : {}) })
      if (sameFixtureTurn) {
        // Take a snapshot of live ownership before staging either delivery.
        // Both host callbacks enter FIFO before either body reaction.
        assert(namespaceReplyIndex === 0 && namespaceReplies.every(({ owner, occurrence }) =>
          suspendedNamespace.get(owner) === occurrence && asyncFrames.get(owner)?.phase === 'waiting-body'),
        'Inactive closure owner at start of fixture batch')
        for (const reply of namespaceReplies) enqueue(toDelivery(reply))
        job = pending.shift()
      } else job = toDelivery(namespaceReplies[namespaceReplyIndex])
    }
    if (!job) return null
    const before = signals.length
    const { url } = job
    if(job.kind==='import-start'&&deferredIntrinsicDag)advanceIntrinsicSubtree(url,true)
    else if(job.kind===intrinsicSignalPrefix+'-turn')advanceIntrinsicSubtree(url)
    else if (job.kind === 'start' || job.kind === 'import-start') start(url)
    else if(job.kind==='intrinsic-import-resume'){
      assert(intrinsicBranchMode&&states.get(url).phase==='intrinsic-import-await','Inactive intrinsic module await')
      evaluate(url)
    }
    else if(job.kind==='owned-queued-async-turn'){
      const controller=queuedAsyncGenerators.get(job.instance)
      assert(controller,'Missing owned queued generator')
      controller.turn(job.reaction)
    }else if(job.kind==='owned-queued-async-consumer'){
      const awaiting=queuedAsyncAwaiters.get(url)
      assert(awaiting?.ticket===job.ticket&&queuedAsyncResults.has(job.ticket)&&states.get(url).phase==='owned-queued-async-wait',
        'Inactive queued generator consumer')
      queuedAsyncAwaiters.delete(url)
      const result=queuedAsyncResults.get(job.ticket)
      generatorResults.set(awaiting.result,result)
      cells.get(awaiting.result).ready=true
      signals.push({kind:'owned-queued-async-delivered',module:url,cell:awaiting.result,ticket:job.ticket,done:result.done,value:scalar(result.value)})
      evaluate(url)
    }
    else if(job.kind==='owned-async-generator-turn'){
      const loop=ownedAsyncLoops.get(url)
      assert(loop && states.get(url).phase==='owned-async-generator-wait','Inactive intrinsic async generator job')
      loop.turn(job.reaction)
    } else if(job.kind==='owned-async-pulse'){
      const values=modules.get(url).m.steps[job.site][1]
      const value=values[job.index]
      trace.push([url,value])
      signals.push({kind:'observe',module:url,value:scalar(value)})
      if(job.index+1<values.length)enqueue({...job,index:job.index+1})
    }
    else if (job.kind === 'deliver-namespace-fixture') {
      assert(states.get(url).phase === 'paused' && suspendedNamespace.get(url) === job.occurrence,
        'Inactive or stale namespace await occurrence')
      suspendedNamespace.delete(url)
      namespaceReplyIndex++
      if (parallelAsyncClosures || stagedClosure) {
        const frame = asyncFrames.get(url)
        assert(frame?.phase === 'waiting-body' && (!stagedClosure?.sites || frame.site === job.site), 'Inactive parallel async closure frame')
        enqueue({ kind: 'resume-async-closure', url, closure: frame.cell, occurrence: job.occurrence, fulfilled: job.fulfilled, ...(Object.hasOwn(job, 'site') ? { site: job.site } : {}), ...(Object.hasOwn(job, 'value') ? { value: job.value } : {}) })
      } else enqueue({ kind: 'pause', url, occurrence: job.occurrence, fulfilled: job.fulfilled })
    } else if (job.kind === 'fixture-delivery') {
      assert(fixtureReply?.module === url && states.get(url).phase === 'paused', 'Inactive joined await owner')
      enqueue({ kind: 'pause', url, fulfilled: fixtureReply.fulfilled })
      fixtureReply = undefined
    } else if (job.kind === 'import-join-complete') {
      assert(join?.requests.every(({ state }) => state === 'settled'), 'Joined imports not settled')
      evaluate(url)
    } else if (job.kind === 'resume-async-closure') {
      const frame = asyncFrames.get(url)
      assert(frame?.phase === 'waiting-body' && states.get(url).phase === 'paused' &&
        (!(parallelAsyncClosures || stagedClosure) || job.closure === frame.cell &&
          job.occurrence === (frame.occurrence ?? 1)) && (!stagedClosure?.sites || job.site === frame.site), 'Inactive async closure frame')
      if (stagedClosure?.iterationPair) {
        const effect = stepClosureContinuation(stagedClosure.delta, { site: frame.site, occurrence: frame.occurrence,
          argument: frame.argument, fulfilled: job.fulfilled, reply: job.value })
        if (effect.orderedCaptures) {
          const values = frame.nestedPair.map(({ handle, record }, index) => {
            const value = invokeCallable(handle, url)
            assert(value === effect.orderedCaptures[index], 'Invalid retained iteration cell')
            signals.push({ kind: 'invoke-iteration-callable', module: url, closure: frame.cell, site: frame.site,
              occurrence: frame.occurrence, value, name: record.name })
            return value
          })
          const body = resolveCallable(frame.callable, 'async'), before = body.activation.value
          const projected = values.reduce((sum, value) => {
            const next = sum + value
            assert(Number.isSafeInteger(next), 'Invalid bounded iteration projection')
            return next
          })
          frame.value = before + (projected + effect.addend)
          assert(Number.isSafeInteger(frame.value), 'Invalid modeled scalar update')
          body.activation.value = frame.value
          signals.push({ kind: 'write-parameter-cell', module: url, closure: frame.cell, factory: body.factory,
            parameter: body.activation.name, before, after: frame.value })
        }
        frame.nestedPair = undefined
        frame.phase = effect.orderedCaptures ? 'fulfilled' : 'rejected'
        enqueue({ kind: 'resume-async-closure-caller', url, closure: frame.cell, occurrence: frame.occurrence, site: frame.site })
      } else if (stagedClosure?.iterationCallable) {
        const effect = stepClosureContinuation(stagedClosure.delta, { site: frame.site, occurrence: frame.occurrence,
          argument: frame.argument, fulfilled: job.fulfilled, reply: job.value })
        if (effect.invocation) {
          const value = invokeCallable(frame.nested.handle, url)
          assert(value === effect.invocation.expectedCapture, 'Invalid retained iteration capture')
          signals.push({ kind: 'invoke-iteration-callable', module: url, closure: frame.cell, site: frame.site, occurrence: frame.occurrence, value })
          const partial = frame.retained + value, next = partial + effect.invocation.addend
          assert(Number.isSafeInteger(partial) && Number.isSafeInteger(next), 'Invalid bounded iteration accumulation')
          frame.retained = next
        }
        frame.nested = undefined
        if (effect.next !== null) {
          frame.occurrence++
          frame.nested = allocateIterationCallable(frame, url, frame.occurrence - 1)
          suspendedNamespace.set(url, frame.occurrence)
        } else {
          if (effect.invocation) {
            const body = resolveCallable(frame.callable, 'async'), before = body.activation.value
            frame.value = before + frame.retained
            assert(Number.isSafeInteger(frame.value), 'Invalid modeled scalar update')
            body.activation.value = frame.value
            signals.push({ kind: 'write-parameter-cell', module: url, closure: frame.cell, factory: body.factory,
              parameter: body.activation.name, before, after: frame.value })
          }
          frame.phase = effect.invocation ? 'fulfilled' : 'rejected'
          enqueue({ kind: 'resume-async-closure-caller', url, closure: frame.cell, occurrence: frame.occurrence, site: frame.site })
        }
      } else if (stagedClosure?.retainedCallable) {
        const effect = stepClosureContinuation(stagedClosure.delta, { site: frame.site, occurrence: frame.occurrence,
          argument: frame.argument, fulfilled: job.fulfilled, reply: job.value, local: frame.nested?.record.value })
        if (effect.allocation) {
          const { name, binding, value } = effect.allocation
          const record = Object.freeze({ name, binding, value, allocatedAt: frame.site, occurrence: frame.occurrence })
          frame.nested = { record, handle: registerCallable({ activation: Object.freeze({ name: binding, value }) }) }
          signals.push({ kind: 'allocate-nested-callable', module: url, closure: frame.cell, ...record })
          frame.site = effect.next
          frame.occurrence++
          suspendedNamespace.set(url, frame.occurrence)
        } else {
          if (effect.invocation) {
            const value = invokeCallable(frame.nested.handle, url)
            assert(value === effect.invocation.expectedCapture, 'Invalid retained callable capture')
            const body = resolveCallable(frame.callable, 'async'), before = body.activation.value
            frame.value = before + (value + effect.invocation.addend)
            assert(Number.isSafeInteger(frame.value), 'Invalid modeled scalar update')
            body.activation.value = frame.value
            signals.push({ kind: 'write-parameter-cell', module: url, closure: frame.cell, factory: body.factory,
              parameter: body.activation.name, before, after: frame.value })
          }
          frame.nested = undefined
          frame.phase = job.fulfilled ? 'fulfilled' : 'rejected'
          enqueue({ kind: 'resume-async-closure-caller', url, closure: frame.cell, occurrence: frame.occurrence, site: frame.site })
        }
      } else if (stagedClosure?.loopFinally) {
        const effect = stepClosureContinuation(stagedClosure.delta, { site: frame.site, occurrence: frame.occurrence, argument: frame.argument,
          local: frame.retained, caught: frame.bodyCompletion, fulfilled: job.fulfilled, reply: job.value,
          stack: frame.handlers, handler: frame.handler, iteration: frame.iteration, outerIteration: frame.outerIteration })
        frame.retained = effect.local
        frame.handlers = effect.stack
        frame.handler = effect.handler
        frame.iteration = effect.iteration
        if (effect.outerIteration) frame.outerIteration = effect.outerIteration
        if (effect.next) {
          frame.bodyCompletion = effect.next === 1 ? undefined : effect.completion
          frame.site = effect.next
          frame.occurrence++
          suspendedNamespace.set(url, frame.occurrence)
          signals.push({ kind: effect.next === 2 ? 'enter-loop-finally' : 'loop-finally-backedge',
            module: url, closure: frame.cell, site: frame.site, occurrence: frame.occurrence,
            iteration: frame.iteration, ...(frame.outerIteration ? { outerIteration: frame.outerIteration } : {}), pending: effect.completion })
        } else {
          cleanupCompletion = effect.completion
          const fulfilled = effect.completion.kind === 'normal'
          frame.value = invokeCallable(frame.callable, url, true, frame.argument, fulfilled, fulfilled ? job.value : undefined, frame, true)
          frame.phase = fulfilled ? 'fulfilled' : 'rejected'
          signals.push({ kind: 'exit-loop-finally', module: url, closure: frame.cell, completion: effect.completion })
          enqueue({ kind: 'resume-async-closure-caller', url, closure: frame.cell, occurrence: frame.occurrence, site: frame.site })
        }
      } else if (stagedClosure?.catcher || stagedClosure?.cleanup) {
        const effect = stepClosureContinuation(stagedClosure.delta, { site: frame.site, occurrence: frame.occurrence,
          argument: frame.argument, local: frame.retained, caught: frame.bodyCompletion, fulfilled: job.fulfilled,
          reply: job.value, stack: frame.handlers, handler: frame.handler })
        frame.retained = effect.local
        if (stagedClosure.nestedHandlers) { frame.handlers = effect.stack; frame.handler = effect.handler }
        if (effect.next) {
          frame.bodyCompletion = effect.completion
          frame.site = effect.next
          frame.occurrence++
          suspendedNamespace.set(url, frame.occurrence)
          const catches = stagedClosure.catcher &&
            (stagedClosure.nestedHandlers ? effect.handler.kind === 'catch' : effect.next === 2)
          if (catches) signals.push({ kind: 'enter-closure-catch', module: url, closure: frame.cell,
            occurrence: frame.occurrence, site: frame.site, caught: effect.completion })
          else signals.push({ kind: 'enter-closure-finally', module: url, closure: frame.cell,
            occurrence: frame.occurrence, site: frame.site, pending: effect.completion })
        } else {
          cleanupCompletion = effect.completion
          const fulfilled = effect.completion.kind === 'normal' || effect.completion.kind === 'return'
          if (effect.completion.kind === 'return') frame.value = effect.completion.value
          else if (stagedClosure.cleanup) frame.value =
            invokeCallable(frame.callable, url, true, frame.argument, fulfilled, fulfilled ? job.value : undefined, frame, true)
          frame.phase = fulfilled ? 'fulfilled' : 'rejected'
          const endsFinally = stagedClosure.cleanup || stagedClosure.handledFinally &&
            (!stagedClosure.nestedHandlers || stagedClosure.nestedFinally)
          signals.push({ kind: endsFinally ? 'finish-closure-finally' : 'finish-closure-catch',
            module: url, closure: frame.cell, completion: effect.completion })
          enqueue({ kind: 'resume-async-closure-caller', url, closure: frame.cell, occurrence: frame.occurrence, site: frame.site })
        }
      } else {
        const before = frame.retained
        const outcome = stagedClosure?.controlGraph ? stepClosureContinuation(stagedClosure.delta, {
          site: frame.site ?? frame.occurrence, occurrence: frame.occurrence, argument: frame.argument,
          local: before, fulfilled: job.fulfilled, reply: job.value,
        }) : null
        if (outcome) frame.retained = outcome.local
        if (outcome?.action) signals.push({ kind: 'closure-loop-control', module: url, closure: frame.cell,
          site: frame.site, occurrence: frame.occurrence, action: outcome.action, before, after: frame.retained })
        if (stagedClosure?.branch && !stagedClosure.joins && outcome?.selected != null) {
          signals.push({ kind: 'guarded-closure-edge', module: url, closure: frame.cell,
            occurrence: job.occurrence, selected: outcome.next === null ? 'complete' : 'suspend' })
        }
        if (outcome?.next != null) {
          const previousSite = frame.site
          if (frame.site) frame.site = outcome.next
          frame.occurrence++
          suspendedNamespace.set(url, frame.occurrence)
          if (stagedClosure.loop) signals.push({ kind: 'closure-loop-backedge', module: url, closure: frame.cell,
            site: frame.site, occurrence: frame.occurrence, before: outcome.action ? frame.retained : before,
            after: frame.retained, fuelRemaining: stagedClosure.loop - frame.occurrence + 1 })
          else if (stagedClosure.joins) signals.push({ kind: 'joined-closure-edge', module: url, closure: frame.cell,
            fromSite: previousSite, site: frame.site, occurrence: frame.occurrence, before, after: frame.retained })
          else signals.push({ kind: 'resuspended-async-closure', module: url, closure: frame.cell,
            occurrence: frame.occurrence, local: frame.local, before, after: frame.retained })
        } else {
          frame.value = invokeCallable(frame.callable, url, true, frame.argument, job.fulfilled, job.value, frame,
            Boolean(job.fulfilled && outcome && !outcome.apply), job)
          frame.phase = job.fulfilled ? 'fulfilled' : 'rejected'
          enqueue({ kind: 'resume-async-closure-caller', url,
            ...(parallelAsyncClosures || stagedClosure ? { closure: frame.cell, occurrence: job.occurrence, ...(frame.site ? { site: frame.site } : {}) } : {}) })
        }
      }
    } else if (job.kind === 'resume-async-closure-caller') {
      const frame = asyncFrames.get(url)
      assert(frame && ['fulfilled', 'rejected'].includes(frame.phase) &&
        (!(parallelAsyncClosures || stagedClosure) || job.closure === frame.cell &&
          job.occurrence === (frame.occurrence ?? 1)) && (!stagedClosure?.sites || job.site === frame.site), 'Unsettled async closure caller')
      asyncFrames.delete(url)
      if (frame.phase === 'fulfilled') {
        read(frame.dest)
        cells.get(frame.dest).value = frame.value
        signals.push({ kind: 'write-async-closure-result', module: url, cell: frame.dest, closure: frame.cell })
        evaluate(url)
      } else phase(url, (stagedClosure?.cleanup || stagedClosure?.nestedFinally) && cleanupCompletion?.kind === 'throw' ? 'SourceThrow' : 'FixtureRejection')
    } else if (job.kind === 'pause') {
      if (job.fulfilled) evaluate(url)
      else phase(url, 'FixtureRejection')
    } else if (job.kind === 'import-complete' && job.catches) {
      enqueue({ ...job, kind: 'import-catch' })
    } else if (job.kind === 'import-catch') {
      if (job.outcome === 'ReferenceError' || ((job.joined || job.branchOwned) && job.outcome === 'FixtureRejection') || intrinsicBranchMode&&job.outcome==='SourceThrow') {
        // The actual Error is deliberately unobservable. Equality uses one
        // opaque, machine-owned token per failed standalone module evaluation.
        if (!evaluationErrors.has(job.target)) evaluationErrors.set(job.target, createOpaqueErrorIdentity())
        namespaces.set(bindingKey(url, job.alias), evaluationErrors.get(job.target))
        caughtTargets.set(bindingKey(url, job.alias), { module: job.target, kind: job.outcome })
        signals.push({ kind: 'evaluation-rejection-caught', module: url, alias: job.alias, target: job.target })
      } else {
        assert(job.outcome === 'ok', 'Unmodeled caught import outcome')
        if (!namespaceCache.has(job.target)) namespaceCache.set(job.target, new Map(modules.get(job.target).m.exports))
        namespaces.set(bindingKey(url, job.alias), namespaceCache.get(job.target))
        namespaceTargets.set(bindingKey(url, job.alias), job.target)
      }
      if(intrinsicBranchMode){
        const cell=cells.get(job.alias)
        assert(cell?.importIdentity&&!cell.ready,'Invalid completed import binding')
        cell.value=awaitBinding(url,job.alias)
        cell.ready=true
        signals.push({kind:'import-result-bound',module:url,cell:job.alias,target:job.target,outcome:job.outcome})
      }
      if (job.joined) {
        const request = join?.requests.find(({ alias }) => alias === job.alias)
        assert(request?.state === 'queued', 'Joined import reaction lost ownership')
        request.state = 'settled'
        if (join.requests.every(({ state }) => state === 'settled')) enqueue({ kind: 'import-join-complete', url })
      } else {
        if (job.branchOwned) {
          const request = branchContinuations.get(url)
          assert(request?.state === 'queued' && request.alias === job.alias, 'Importer reaction lost ownership')
          request.state = 'settled'
        }
        evaluate(url)
      }
    } else if (job.outcome === 'ok') {
      if (!namespaceCache.has(job.target)) namespaceCache.set(job.target, new Map(modules.get(job.target).m.exports))
      namespaces.set(bindingKey(url, job.alias), namespaceCache.get(job.target))
      namespaceTargets.set(bindingKey(url, job.alias), job.target)
      signals.push({ kind: 'namespace-ready', module: url, alias: job.alias, target: job.target })
      evaluate(url)
    } else phase(url, job.outcome)
    // DFS insertion order models ready ancestors of the admitted DAG/ring.
    for (const [order, waiting] of waits) if (ready(waiting)) waits.delete(order)
    notifyImporter()
    stepIndex++
    return { job: { ...job }, signals: structuredClone(signals.slice(before)), after: snapshot() }
  }
  function result() {
    assert(!pending.length && !ownedSuspension && !queuedAsyncAwaiters.size && !ownedAsyncLoops.size && !suspendedNamespace.size &&
      (!namespaceReplies || namespaceReplyIndex === namespaceReplies.length) && stepIndex > 0,
    'Linked evaluation still has queued jobs or suspended owners')
    const { phase } = states.get(entry)
    if (phase === 'import-wait' && envelope.format === linkedDynamicBlockedFormat) {
      const waitCycle = blockedWaitCycle()
      assert(waitCycle, 'No mechanically witnessed blocked module cycle')
      return { status: 'BlockedModuleCycle', trace: trace.map((row) => [...row]), waitCycle }
    }
    assert(phase === 'ok' || phase === 'FixtureRejection' || phase === 'SourceThrow' || phase === 'ReferenceError' || phase === 'ModuleNotFound', 'Incomplete linked evaluation')
    const intrinsicFailureOwner=staticIntrinsicProvider?.module??deferredIntrinsicDag?.eagerRoot
    const eagerFailure=intrinsicFailureOwner?intrinsicSubtree?.snapshot().records.find(r=>r.id===intrinsicFailureOwner)?.failure:undefined
    const result = { status: phase, trace: trace.map((row) => [...row]),
      ...(asyncIteratorFailure&&phase==='SourceThrow'?{rejectionOrigin:entry,rejection:asyncIteratorFailure.value}:{}),
      ...(eagerFailure&&phase==='SourceThrow'?{rejectionOrigin:eagerFailure.origin,rejection:projectOwnedRejection(eagerFailure.value)}:{}),
      ...((stagedClosure?.cleanup || stagedClosure?.catcher || stagedClosure?.loopFinally) && cleanupCompletion ? { completion: { ...cleanupCompletion } } : {}) }
    if (phase !== 'ok' || !exportRead) return result
    const value = read(exportRead.cell)
    const tagged = value === undefined && namespaceOrdinaryUndefinedUsed || typeof value === 'bigint' && namespaceOrdinaryBigIntUsed
    assert((tagged ? scalar(value).kind : moduleScalarType(value)) === exportRead.type, 'Export read scalar type mismatch')
    return { ...result, output: { ...exportRead, value: tagged ? scalar(value) : value } }
  }
  return { snapshot, step, result }
}

export function runLinkedModuleEnvelope(envelope, options = undefined) {
  const machine = createLinkedModuleStepper(envelope, options)
  while (machine.step() !== null) { /* drain exactly the explicit jobs */ }
  return machine.result()
}

export const linkedReplayWitnessFormat = 'portable-linked-job-prefix/1'

// Traverse the bounded, locally reconstructed expected shape, never use
// supplied record values to initialize runtime state.
export function exactRecord(expected, proposed) {
  if (Object.is(expected, proposed)) return true
  if (!expected || !proposed || typeof expected !== 'object' || typeof proposed !== 'object') return false
  if (Array.isArray(expected)) {
    return Array.isArray(proposed) && proposed.length === expected.length &&
      expected.every((value, index) => Object.hasOwn(proposed, index) && exactRecord(value, proposed[index]))
  }
  if (Array.isArray(proposed)) return false
  const names = Object.keys(expected)
  return Object.keys(proposed).length === names.length &&
    names.every((name) => Object.hasOwn(proposed, name) && exactRecord(expected[name], proposed[name]))
}

export function replayLinkedModulePrefix(envelope, witness, options = undefined) {
  const machine = createLinkedModuleStepper(envelope, options)
  assert(shape(witness, 'envelope,format,prefix') && witness.format === linkedReplayWitnessFormat &&
    bounded(witness.prefix, 17), 'Invalid linked replay witness')
  assert(exactRecord(envelope, witness.envelope), 'Linked replay envelope mismatch')
  const observations = []
  for (let i = 0; i < witness.prefix.length; i++) {
    const reconstructed = machine.step()
    assert(reconstructed && exactRecord(reconstructed, witness.prefix[i]), 'Linked replay prefix mismatch at ' + i)
    for (const signal of reconstructed.signals) if (signal.kind === 'observe') {
      observations.push({ module: signal.module, value: signal.value })
    }
  }
  const snapshot = machine.snapshot()
  const next = machine.step()
  return { snapshot, observations, next, result: next === null ? machine.result() : null }
}

function executeLinkedScalarStep([tag,dest,src],id,cells,trace,effects,scalar){
  const [kind,value]=tag==='observe'?dest:src
  const operand=kind==='cell'?cells.get(value):{ready:true,value}
  if(!operand.ready)return 'ReferenceError'
  if(tag==='observe'){
    trace.push([id,operand.value])
    effects.push({kind:'observe',module:id,value:scalar(operand.value)})
  }else{
    const target=cells.get(dest)
    if(tag==='write'&&!target.ready)return 'ReferenceError'
    target.ready=true
    target.value=operand.value
    effects.push({kind:tag,module:id,cell:dest,value:scalar(operand.value)})
  }
}

function createChordStepper(envelope, options) {
  const { modules, cells, scope, awaitPlan, pendingOwner, pendingCount, pendingSites } = admit(envelope)
  for (const record of modules.values()) record.m = structuredClone(record.m)
  let descriptor, fixtureReplies, pendingReplies
  if (options !== undefined) {
    if ([linkedIntrinsicSiblingsFormat, linkedIntrinsicCompetingSiblingsFormat, linkedIntrinsicDependencyDagFormat, linkedIntrinsicCondensationFormat, linkedOwnedThenableFormat, linkedOwnedThenPropertyFormat, linkedOwnedNestedThenableFormat, linkedComputedAllFormat, linkedComputedAggregateFormat].includes(envelope.format))
      assert(!Object.hasOwn(options, 'fixtureReplies') && !Object.hasOwn(options, 'pendingReplies'),
        'Intrinsic sibling DAG does not admit fixture replies')
    assert(shape(options, 'exportRead') || shape(options, 'fixtureReplies') ||
      shape(options, 'exportRead,fixtureReplies') || shape(options, 'pendingReplies') ||
      shape(options, 'exportRead,pendingReplies'), 'Invalid linked reader options')
    if (Object.hasOwn(options, 'pendingReplies')) {
      const sites = pendingSites.length ? pendingSites : [{ owner: pendingOwner, occurrence: 1, count: pendingCount }]
      const count = sites.reduce((n, site) => n + site.count, 0)
      assert(pendingOwner && tuple(options.pendingReplies, count) && Array.from(options.pendingReplies).every((reply) => {
        if (!shape(reply, 'fulfilled,inputIndex,occurrence,owner,value')) return false
        const site = sites.find((candidate) => candidate.owner === reply.owner && candidate.occurrence === reply.occurrence)
        return site && Number.isInteger(reply.inputIndex) && reply.inputIndex >= 0 && reply.inputIndex < site.count &&
          typeof reply.fulfilled === 'boolean' && Number.isInteger(reply.value) && reply.value >= 0 && reply.value <= 9999
      }) && new Set(options.pendingReplies.map(({ occurrence, inputIndex }) => occurrence + ':' + inputIndex)).size === count,
      'Invalid pending input reply sequence')
      if (envelope.format === linkedPendingGroupsFormat) {
        assert(options.pendingReplies.every(({ fulfilled }) => fulfilled), 'Activated pending groups admit only fulfillment fixtures')
      } else if (envelope.format === linkedPendingOverlapRejectionFormat) {
        // A structurally supervised fixture only: B is an all-group that
        // has exactly one rejection and its rejecting delivery comes before
        // A becomes ready. Host unhandled-rejection reporting is not modeled.
        const rejected = options.pendingReplies.filter(({ fulfilled }) => !fulfilled)
        const rejectIndex = options.pendingReplies.indexOf(rejected[0])
        const deliveredA = options.pendingReplies.slice(0, rejectIndex).filter(({ occurrence }) => occurrence === 1).length
        assert(pendingSites[0].mode === 'all' && pendingSites[1].mode === 'all' && rejected.length === 1 &&
          rejected[0].occurrence === 2 && deliveredA < 2, 'Expected supervised B rejection while A is pending')
      } else if (pendingSites.length) {
        const first = options.pendingReplies.filter(({ occurrence }) => occurrence === 1)
          .map(({ inputIndex, fulfilled, value }) => [inputIndex, fulfilled, value])
        const completion = first.map((_, index) => reducePendingAggregate(pendingSites[0].mode, first.slice(0, index + 1), first.length).completion)
          .find(Boolean)
        assert(completion?.fulfilled, 'Pending sequence requires first aggregate fulfillment')
      }
      pendingReplies = options.pendingReplies.map((reply) => ({ ...reply }))
    }
    if (Object.hasOwn(options, 'fixtureReplies') && awaitPlan?.delayedOwner) {
      const { owner, after } = awaitPlan.delayedOwner
      const pending = new Set(awaitPlan.initiallyReady)
      assert(bounded(options.fixtureReplies, 3) && options.fixtureReplies.length >= 2, 'Invalid dependent fixture replies')
      fixtureReplies = options.fixtureReplies.map((reply) => {
        assert((shape(reply, 'fulfilled,owner') || shape(reply, 'fulfilled,occurrence,owner') && reply.occurrence === 1) &&
          typeof reply.fulfilled === 'boolean' && pending.delete(reply.owner), 'Fixture reply targets an inactive or duplicate owner')
        if (reply.owner === after && reply.fulfilled) pending.add(owner)
        return { ...reply, occurrence: 1 }
      })
      assert(!pending.size, 'Missing dependent fixture reply')
    } else if (Object.hasOwn(options, 'fixtureReplies')) {
      const parallel = awaitPlan?.initiallyReady.length >= 2
      const sequential = awaitPlan?.resuspends && awaitPlan.initiallyReady.length === 1
      assert((parallel || sequential) && tuple(options.fixtureReplies, parallel ? awaitPlan.initiallyReady.length : 2) &&
        options.fixtureReplies.every((reply) => (shape(reply, 'fulfilled,occurrence,owner') ||
          (parallel && shape(reply, 'fulfilled,owner'))) && typeof reply.fulfilled === 'boolean' &&
          awaitPlan.initiallyReady.includes(reply.owner)), 'Invalid fixture reply sequence')
      fixtureReplies = options.fixtureReplies.map((reply) => ({
        owner: reply.owner, occurrence: Object.hasOwn(reply, 'occurrence') ? reply.occurrence : 1,
        fulfilled: reply.fulfilled,
      }))
      assert(parallel ? new Set(fixtureReplies.map(({ owner }) => owner)).size === fixtureReplies.length &&
        fixtureReplies.every((reply) => reply.occurrence === 1) :
        fixtureReplies.every((reply, index) => reply.occurrence === index + 1), 'Invalid fixture reply occurrence sequence')
    }
  }
  assert((envelope.format !== linkedAsyncOpenSiblingFormat && envelope.format !== linkedAsyncOpenDagFormat && envelope.format !== linkedAsyncOpenDependentFormat) || fixtureReplies, 'Open sibling waits require individually scripted host replies')
  assert(!pendingOwner || pendingReplies, 'Pending race requires explicit fixture replies')
  if (options && Object.hasOwn(options, 'exportRead')) {
    assert(shape(options.exportRead, 'cell,export,module,type'), 'Invalid export read descriptor')
    descriptor = { ...options.exportRead }
    assert(scope.has(descriptor.module) && (['number', 'boolean'].includes(descriptor.type) ||
      descriptor.type === 'string' && envelope.format === linkedIntrinsicBindStatusFormat ||
      descriptor.type === 'null' && envelope.format === linkedIntrinsicBindNullFormat) &&
      modules.get(descriptor.module).m.exports.some(([n, id]) => n === descriptor.export && id === descriptor.cell),
    'Invalid chord export read provenance')
  }
  const trace = [], effects = []
  const scalar = describeModuleScalar
  const intrinsic=[linkedIntrinsicCompetingSiblingsFormat,linkedIntrinsicDependencyDagFormat,linkedIntrinsicCondensationFormat,linkedOwnedThenableFormat,linkedOwnedThenPropertyFormat,linkedOwnedNestedThenableFormat,linkedComputedAllFormat,linkedComputedAggregateFormat].includes(envelope.format)
  const records = intrinsic ? null : [...modules].map(([id, { m }]) => ({
    id, requests: m.requests, body: m.steps.map(([tag, v, operand, increment, onRejected, chain], i) => tag === 'pause' ? ['await', v === 1] :
      tag === 'promise-bind-projection-await' ? [tag, increment, i, Array.isArray(onRejected) ? 'allSettled' : 'all'] :
      tag === 'promise-bind-chain-await' ? [tag, increment, onRejected, chain, i] :
      tag === 'promise-bind-await' ? [tag, increment, onRejected, i] :
      tag === 'promise-await' ? ['promise-await', v, operand] :
      tag === 'promise-then-await' ? ['promise-then-await', v, operand, increment] :
      tag === 'pending-group-open' ? [tag, v, operand, increment] :
      tag === 'pending-group-await' ? [tag, v] :
      tag === 'promise-pending-bounded-await' ? [tag, v, operand] :
      (tag === 'promise-pending-race-await' || tag === 'promise-pending-any-await' || tag === 'promise-pending-all-await' || tag === 'promise-pending-all-settled-await') ? [tag] :
      (tag === 'promise-all-await' || tag === 'promise-race-await' || tag === 'promise-all-settled-await' || tag === 'promise-any-await') ? [tag, v] :
      tag === 'promise-finally-await' ? ['promise-finally-await', v, operand, increment] :
      tag === 'promise-chain-await' ? ['promise-chain-await', v, operand, increment] :
      tag === 'promise-branch-await' ? ['promise-branch-await', v, operand, increment, onRejected] : ['step', i]),
  }))
  const entry = envelope.entry
  const execute = (id, index, delivered, effect) => {
    if(effect==='thenable-observe'||effect==='computed-observe'){
      trace.push([id,delivered])
      effects.push({kind:'observe',module:id,value:scalar(delivered)})
      return
    }
    const [tag, dest, src, , projectionIndex] = modules.get(id).m.steps[index]
    if(tag==='promise-computed-aggregate-bind'||tag==='promise-computed-all-bind'){
      const target=cells.get(dest), [,,,selector,mode='all']=modules.get(id).m.steps[index]
      assert(!target.ready,'Computed aggregate binding already initialized')
      const value=projectComputedAggregateScalar(mode,delivered,selector)
      target.ready=true
      target.value=value
      effects.push({kind:'init',module:id,cell:dest,value:scalar(target.value)})
      return
    }
    if(tag==='promise-owned-thenable-await'){
      const target=cells.get(dest)
      assert(!target.ready,'Owned thenable binding already initialized')
      target.ready=true
      target.value=delivered
      effects.push({kind:'init',module:id,cell:dest,value:scalar(delivered)})
      return
    }
    if (tag === 'promise-bind-await' || tag === 'promise-bind-chain-await' || tag === 'promise-bind-projection-await') {
      const target = cells.get(src)
      if (dest === 'write' && !target.ready) return 'ReferenceError'
      let value = delivered
      if (tag === 'promise-bind-projection-await') {
        assert(tuple(delivered, 2), 'Invalid modeled aggregate payload')
        if (Array.isArray(projectionIndex)) {
          const [slot, field] = projectionIndex
          const record = delivered[slot]
          const [, , , inputs] = modules.get(id).m.steps[index]
          const expected = inputs[slot][0] ? 'fulfilled' : 'rejected'
          assert(record?.status === expected && Object.hasOwn(record, field) &&
            (field === 'status' ? record[field] === expected : Number.isInteger(record[field])),
          'Invalid modeled aggregate outcome')
          value = projectionIndex.length === 3 ? record[field] === projectionIndex[2] : record[field]
        } else {
          assert(delivered.every((n) => Number.isInteger(n)), 'Invalid modeled aggregate payload')
          value = delivered[projectionIndex]
        }
        assert(moduleScalarType(value) === bindingProjectionType(projectionIndex), 'Invalid modeled projection scalar type')
      }
      target.ready = true
      target.value = value
      effects.push({ kind: dest, module: id, cell: src, value: scalar(value) })
      return
    }
    return executeLinkedScalarStep(modules.get(id).m.steps[index],id,cells,trace,effects,scalar)
  }
  const scheduler=intrinsic?
    createIntrinsicModuleEvaluation(entry,Array.from(modules.values(),({m})=>m),execute):
    createSccTransitionStepper(entry,records,execute,chordModes[envelope.format].reactions==='split',Boolean(fixtureReplies),
      envelope.format===linkedAsyncOpenDagFormat||envelope.format===linkedAsyncOpenDependentFormat?3:2)
  let replyIndex = 0
  function snapshot() {
    return { format: 'portable-linked-chord-evaluation-record/1', entry,
      ...scheduler.snapshot(), observationCount: trace.length,
      cells: [...cells].map(([id, cell]) => ({ id, mutable: cell.mutable,
        contents: cell.ready ? scalar(cell.value) : { kind: 'uninitialized' } })),
    }
  }
  function step() {
    effects.length = 0
    let job = scheduler.step()
    if (!job && fixtureReplies && replyIndex < fixtureReplies.length) {
      // Internal settlement jobs quiesce before the next scripted host reply.
      // The scheduler consumes only a still-pending reaction for that owner.
      job = scheduler.step(fixtureReplies[replyIndex])
      replyIndex++
    }
    if (!job && pendingReplies && replyIndex < pendingReplies.length) {
      job = scheduler.deliverPendingInput(pendingReplies[replyIndex])
      replyIndex++
    }
    if (!job) return null
    return { ...job, signals: structuredClone(effects), after: snapshot() }
  }
  function result() {
    const { status, rejection, rejectionOrigin } = scheduler.result()
    const base = { status, trace: trace.map((row) => [...row]), ...(status === 'PromiseRejection' ?
      { rejection, ...(rejectionOrigin !== undefined ? { rejectionOrigin } : {}) } : {}) }
    if (status !== 'ok' || !descriptor) return base
    const value = cells.get(descriptor.cell)
    assert(value.ready && moduleScalarType(value.value) === descriptor.type, 'Chord export read scalar type mismatch')
    return { ...base, output: { ...descriptor, value: value.value } }
  }
  return { snapshot, step, result }
}

// Versioned handoff matrix. Existing envelopes retain their original format
// and capability identifiers; the wrapper is opt-in and has no authority.
export const linkedChordDispatchFormat = 'portable-linked-module-chord-dispatch/1'
const chordModes = Object.freeze({
  [linkedComputedAggregateFormat]: Object.freeze({ family: 'computed-aggregate-dag', awaits: 2, topology: 'computed-aggregate-static-dependencies', reactions: 'split' }),
  [linkedComputedAllFormat]: Object.freeze({ family: 'computed-all-dag', awaits: 2, topology: 'computed-all-static-dependencies', reactions: 'split' }),
  [linkedOwnedNestedThenableFormat]: Object.freeze({ family: 'owned-thenable-dag', awaits: 2, topology: 'owned-thenable-static-dependencies', reactions: 'split' }),
  [linkedOwnedThenPropertyFormat]: Object.freeze({ family: 'owned-thenable-dag', awaits: 2, topology: 'owned-thenable-static-dependencies', reactions: 'split' }),
  [linkedOwnedThenableFormat]: Object.freeze({ family: 'owned-thenable-dag', awaits: 2, topology: 'owned-thenable-static-dependencies', reactions: 'split' }),
  [linkedIntrinsicCondensationFormat]: Object.freeze({ family: 'intrinsic-condensation', awaits: 2, topology: 'bounded-closed-pair-condensation', reactions: 'split' }),
  [linkedIntrinsicDependencyDagFormat]: Object.freeze({ family: 'intrinsic-dependency-dag', awaits: 2, topology: 'bounded-intrinsic-static-dependencies', reactions: 'split' }),
  [linkedIntrinsicCompetingSiblingsFormat]: Object.freeze({ family: 'intrinsic-sibling-dag', awaits: 2, topology: 'two-ready-intrinsic-sibling-owners', reactions: 'split' }),
  [linkedIntrinsicSiblingsFormat]: Object.freeze({ family: 'intrinsic-sibling-dag', awaits: 2, topology: 'two-ready-intrinsic-sibling-owners', reactions: 'split' }),
  [linkedAsyncOpenDependentFormat]: Object.freeze({ family: 'async-open-scc', awaits: 3, topology: 'bounded-open-scc-and-dependent-dag', reactions: 'split' }),
  [linkedAsyncOpenDagFormat]: Object.freeze({ family: 'async-open-scc', awaits: null, topology: 'bounded-open-scc-and-independent-dag', reactions: 'split' }),
  [linkedAsyncOpenSiblingFormat]: Object.freeze({ family: 'async-open-scc', awaits: 2, topology: 'bounded-open-tail-and-sibling-scc', reactions: 'split' }),
  [linkedAsyncOpenTwoFormat]: Object.freeze({ family: 'async-open-scc', awaits: 2, topology: 'bounded-open-serial-tail-root-scc', reactions: 'split' }),
  [linkedAsyncOpenFormat]: Object.freeze({ family: 'async-open-scc', awaits: 1, topology: 'bounded-open-leaf-await-scc', reactions: 'split' }),
  [linkedIntrinsicBindStatusFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-intrinsic-bind-projection', reactions: 'split' }),
  [linkedIntrinsicBindProjectionFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-intrinsic-bind-projection', reactions: 'split' }),
  [linkedIntrinsicBindAdoptionFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-intrinsic-bind-adoption', reactions: 'split' }),
  [linkedIntrinsicBindChainFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-intrinsic-bind-chain', reactions: 'split' }),
  [linkedIntrinsicBindNullFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-intrinsic-bind', reactions: 'split' }),
  [linkedIntrinsicBindFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-intrinsic-bind', reactions: 'split' }),
  [linkedPendingOverlapRejectionFormat]: Object.freeze({ family: 'closed-scc', awaits: 2, topology: 'bounded-closed-scc-fixture-pending-groups', reactions: 'split' }),
  [linkedPendingGroupsFormat]: Object.freeze({ family: 'closed-scc', awaits: 2, topology: 'bounded-closed-scc-fixture-pending-groups', reactions: 'split' }),
  [linkedPendingSequenceFormat]: Object.freeze({ family: 'closed-scc', awaits: 2, topology: 'bounded-closed-scc-fixture-pending-sequence', reactions: 'split' }),
  [linkedPendingBoundedFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-fixture-pending-aggregate', reactions: 'split' }),
  [linkedPendingAllSettledFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-fixture-pending-all-settled', reactions: 'split' }),
  [linkedPendingAllFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-fixture-pending-all', reactions: 'split' }),
  [linkedPendingAnyFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-fixture-pending-any', reactions: 'split' }),
  [linkedPendingRaceFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-fixture-pending-race', reactions: 'split' }),
  [linkedIntrinsicAnyFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-intrinsic-any', reactions: 'split' }),
  [linkedIntrinsicAllSettledFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-intrinsic-all-settled', reactions: 'split' }),
  [linkedIntrinsicRaceFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-intrinsic-race', reactions: 'split' }),
  [linkedIntrinsicAllFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-intrinsic-all', reactions: 'split' }),
  [linkedIntrinsicFinallyFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-intrinsic-finally', reactions: 'split' }),
  [linkedAdoptingOutcomeFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-intrinsic-adoption', reactions: 'split' }),
  [linkedAdoptingChainFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-intrinsic-adoption', reactions: 'split' }),
  [linkedBoundedChainFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-intrinsic-bounded-chain', reactions: 'split' }),
  [linkedIntrinsicChainFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-intrinsic-chain', reactions: 'split' }),
  [linkedIntrinsicBranchFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-intrinsic-branch', reactions: 'split' }),
  [linkedIntrinsicThenFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-intrinsic-then', reactions: 'split' }),
  [linkedIntrinsicPromiseFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc-intrinsic-promise', reactions: 'split' }),
  [linkedStructuralTwoAwaitUnifiedFormat]: Object.freeze({ family: 'closed-scc', awaits: 2, topology: null, reactions: 'split' }),
  [linkedStructuralSequentialAwaitFormat]: Object.freeze({ family: 'closed-scc', awaits: 2, topology: 'bounded-closed-scc-single-await-owner', reactions: 'split' }),
  [linkedStructuralTwoAwaitFormat]: Object.freeze({ family: 'closed-scc', awaits: 2, topology: null, reactions: 'split' }),
  [linkedStructuralSccFormat]: Object.freeze({ family: 'closed-scc', awaits: 1, topology: 'bounded-closed-scc', reactions: 'combined' }),
  [linkedFigureEightFormat]: Object.freeze({ awaits: 1, topology: 'figure-eight', reactions: 'combined' }),
  [linkedTwoChordFormat]: Object.freeze({ awaits: 1, topology: 'spanning-cycle-two-chords', reactions: 'combined' }),
  [linkedChordFormat]: Object.freeze({ awaits: 1, topology: 'single-tla', reactions: 'combined' }),
  [linkedChordTwoAwaitFormat]: Object.freeze({ awaits: 2, topology: 'serial-dfs-ancestry', reactions: 'combined' }),
  [linkedChordParallelFormat]: Object.freeze({ awaits: 2, topology: 'parallel-dfs-branches', reactions: 'split' }),
})

export function describeLinkedChordCapability(envelope) {
  // Do not accept topology from the sender. Admission checks actual source-
  // ordered requests, SCC size/closure, cell provenance and await placement.
  const info = describeLinkedModuleCapability(envelope)
  assert(info.family === 'chord-scc', 'Expected negotiated chord envelope')
  return { format: linkedChordDispatchFormat, capability: info.capability, width: info.sccWidth,
    awaits: info.awaits, topology: info.topology, reactions: info.reactions }
}

export function runLinkedChordDispatch(request, options = undefined) {
  assert(shape(request, 'descriptor,envelope'), 'Invalid chord dispatch handoff')
  const verified = describeLinkedChordCapability(request.envelope)
  assert(exactRecord(verified, request.descriptor), 'Chord dispatch descriptor mismatch')
  return runLinkedModuleEnvelope(request.envelope, options)
}

// Semantic requirements only: no authority, signature or interpretation of
// an inspection snapshot. Describe the format actually admitted by the reader.
export const linkedModuleDispatchFormat = 'portable-linked-module-dispatch/1'
export function describeLinkedModuleCapability(envelope) {
  const admission = admit(envelope)
  const { imports, pauses, sccSize, chordTopology, awaitPlan, ownedComposition, intrinsicReadiness, deferredIntrinsicDag, pendingPlan, pendingSites, namespaceConsumers, namespaceAwaitOwners, namespaceAwaitDependency, namespaceKeysUsed, callableRoutes, namespaceCallableUsed, namespaceCaptureUsed, namespaceFactoryUsed, namespaceMutableFactoryUsed, namespaceAsyncClosureUsed, parallelAsyncClosures, asyncClosureSites, namespaceJson } = admission
  const capability = capabilityFor(envelope.format, admission)
  const mode = Object.hasOwn(chordModes, capability) ? chordModes[capability] : null
  if (mode) assert((mode.awaits === null || pauses === mode.awaits) && (mode.topology === null || chordTopology === mode.topology), 'Chord matrix admission mismatch')
  return {
    format: linkedModuleDispatchFormat,
    capability,
    ...(capability === linkedJsonHostFormat ? { hostPolicy: linkedJsonPolicy } :
      namespaceJson ? { hostPolicy: linkedJsonNamespacePolicy } : {}),
    family: ownedComposition?.asyncFromSync ? 'owned-async-from-sync' : ownedComposition?.asyncIterator ? 'owned-async-iterator' : envelope.format === linkedNamespaceGraphFormat ? 'namespace-graph' : capability === linkedNamespaceAsyncFormat ? 'namespace-async-dependency' : capability === linkedNamespaceCallableFormat ? 'synchronous-namespace-live-callable' : capability === linkedUnicodeNamespaceExportsFormat || capability === linkedQuotedNamespaceExportsFormat || capability === linkedNamespaceExportsFormat ? 'synchronous-namespace-exports' : capability === linkedDefaultCallableFormat ? 'synchronous-default-callable' : capability === linkedDynamicBlockedFormat ? 'dynamic-wait-cycle' : capability === linkedJsonHostFormat ? 'static-with-module-provider' : capability === linkedSyncOpenFormat ? 'sync-open-scc' : deferredIntrinsicDag?.component ? 'bundle-import' : mode ? (mode.family ?? 'chord-scc') : sccSize ? 'closed-ring-scc' : imports ? 'bundle-import' : 'static-dag',
    topology: deferredIntrinsicDag?.eagerRoot ? 'eager-deferred-intrinsic-dependencies' : deferredIntrinsicDag?.component ? 'deferred-intrinsic-condensation' : deferredIntrinsicDag ? 'deferred-intrinsic-dependency-dag' : envelope.format === linkedNamespaceGraphFormat || capability === linkedNamespaceAsyncFormat ? 'acyclic-static' : capability === linkedNamespaceCallableFormat || capability === linkedUnicodeNamespaceExportsFormat || capability === linkedQuotedNamespaceExportsFormat || capability === linkedNamespaceExportsFormat || capability === linkedDefaultCallableFormat ? (sccSize ? 'bounded-synchronous-scc' : 'acyclic-static') : capability === linkedDynamicBlockedFormat ? 'static-return-path-to-awaiting-importer' : capability === linkedSyncOpenFormat ? 'bounded-open-sync-scc' : mode ? chordTopology : sccSize ? 'closed-directed-ring' : imports ? 'deferred-bundle' : 'acyclic-static',
    reactions: ownedComposition?.asyncIterator ? 'split' : mode?.reactions ?? (imports || pauses > 1 ? 'queued' : pauses ? 'single' : 'none'),
    awaits: ownedComposition?.asyncIterator ? (ownedComposition.adapterUnwrapPaths??ownedComposition.methodAwaits) : pauses,
    deferredImports: imports,
    sccWidth: sccSize,
    ...(intrinsicReadiness ? { intrinsicReadiness } : {}),
    ...(ownedComposition ? { ownedComposition } : {}),
    ...(deferredIntrinsicDag ? { deferredIntrinsicDag } : {}),
    ...(namespaceConsumers ? { namespaceConsumers } : {}),
    ...(envelope.format === linkedNamespaceGraphFormat ? { namespaceFeatures: {
      names: 'utf16-well-formed', ownKeys: namespaceKeysUsed,
      suspension: namespaceAwaitDependency ? 'owned-dependent-awaits' : namespaceAwaitOwners ? 'owned-parallel-awaits' : pauses === 0 ? 'none' : 'owned-single-await',
      ...(namespaceAwaitOwners ? { owners: namespaceAwaitOwners } : {}),
      ...(parallelAsyncClosures ? { asyncClosureSites } : {}),
      ...(namespaceAwaitDependency ? { dependency: namespaceAwaitDependency } : {}),
      ...(namespaceCallableUsed ? { callables: namespaceAsyncClosureUsed ? 'owned-bounded-async-parameter-closure' : namespaceMutableFactoryUsed ? 'owned-mutable-numeric-parameter-factory' : namespaceFactoryUsed ? 'owned-numeric-parameter-factory' : namespaceCaptureUsed ? 'lexical-nullary-scalar' : 'literal-nullary', callableRoutes } : {}),
    } } : {}),
    ...(awaitPlan ? { awaitPlan } : {}),
    ...(pendingPlan ? { pendingPlan } : {}),
    ...(pendingSites.length ? { pendingSites } : {}),
  }
}

export function runLinkedModuleDispatch(request, options = undefined) {
  assert(shape(request, 'descriptor,envelope'), 'Invalid linked module dispatch handoff')
  const verified = describeLinkedModuleCapability(request.envelope)
  assert(exactRecord(verified, request.descriptor), 'Linked module dispatch descriptor mismatch')
  return runLinkedModuleEnvelope(request.envelope, options)
}
