import { createIntrinsicDependencyStepper } from './reference-scc.mjs'

// Normalization of already-linked ordered requests and indexed evaluation
// operations. A caller supplies only the selected records and the local scalar
// evaluator. Import policy, wire shapes, namespace cache and effect grants
// live outside this module.
export function createIntrinsicModuleEvaluation(entry, linkedModules, execute, additionalRoots = []) {
  const records = Array.from(linkedModules, ({ url, requests, steps }) => ({
    id: url,
    requests: [...requests],
    body: steps.map((op, index) => op[0]==='owned-iterator-for-await-body'?['continue-owned-body',index,op[3],true,true]:op[0]==='owned-array-for-await-body'?['continue-owned-body',index,op.length>=6?op[5]:op[3],...(op.length>=5?[true]:[]),...(op.length>=6?[true]:[]),...(op.length===9?[op[8]==='union-completion'?'union':op[8]==='symbol-completion'?'symbol':op[8]==='record-completion'?'record':op[8]==='ground-completion'?'ground':op[8]==='special-completion'?'special':op[8]==='exact-completion'?'exact':op[8]==='mixed-completion'?'mixed':'error']:op.length===8&&op[5]===op[3]*3?['catch']:op.length===7&&op[5]===op[3]*3?[3]:[])] : ['promise-chain-await','promise-await'].includes(op[0]) ? structuredClone(op) :
      op[0] === 'promise-computed-aggregate-bind' ? [op[0],structuredClone(op[2]),index,op[4],...(op[4]==='any'?[structuredClone(op[3])]:[])] :
      ['promise-owned-thenable-await','promise-computed-all-bind'].includes(op[0]) ? [op[0], structuredClone(op[2]), index] : ['step', index]),
  }))
  return createIntrinsicDependencyStepper(entry, records, execute, [...additionalRoots])
}
