import { createLinkedModuleStepper, describeLinkedModuleCapability } from './linked-module-envelope.mjs'

// Experimental adapter to the existing linked runtime. The paired reader is
// pinned by the harness, never selected by artifact metadata. No registry,
// effect grant, certificate, or new command is added by this adapter.
export function runOrdinaryProgramCut(bytes, { readOrdinaryProgramCut }) {
  const { program, result: [name, type] } = readOrdinaryProgramCut(bytes)
  const capability = describeLinkedModuleCapability(program)
  if (capability.capability !== 'portable-linked-module-namespace-graph/2+bounded-lexical-binding+bounded-expression-tree+bounded-ordinary-call+parameter-factory') throw Error('Unsupported closed Program runtime')
  const port = { exportRead: { module: program.entry, export: name, cell: program.entry + ':' + name, type } }
  const machine = createLinkedModuleStepper(program, port)
  while (machine.step()) {}
  const observed = machine.result()
  if (observed.status !== 'ok' || observed.trace.length !== 1 ||
    observed.trace[0][0] !== program.entry || typeof observed.trace[0][1] !== 'number' ||
    typeof observed.output?.value !== 'number') throw Error('Unexpected closed Program outcome or effect')
  return { result: observed.output.value, effects: [['observe', observed.trace[0][1]]] }
}
