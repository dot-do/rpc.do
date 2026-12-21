import { createLinkedModuleStepper, describeLinkedModuleCapability } from './linked-module-envelope.mjs'

// Experimental adapter to the existing linked runtime. The paired reader is
// pinned by the harness, never selected by artifact metadata. No registry,
// effect grant, certificate, or new command is added by this adapter.
const capabilities = Object.freeze({
  'portable-program/closed-linked-ordinary/1':
    'portable-linked-module-namespace-graph/2+bounded-lexical-binding+bounded-expression-tree+bounded-ordinary-call+parameter-factory',
  'portable-program/closed-linked-ordinary-abrupt/1':
    'portable-linked-module-namespace-graph/2+bounded-sync-finally+bounded-lexical-binding+bounded-expression-tree+bounded-ordinary-call+parameter-factory',
})

export function inspectOrdinaryProgramCutAdapter(bytes, { readOrdinaryProgramCut }) {
  const { program, result: [name, type], format } = readOrdinaryProgramCut(bytes)
  const capability = describeLinkedModuleCapability(program)
  if (capability.capability !== capabilities[format]) throw Error('Unsupported closed Program runtime')
  const port = { exportRead: { module: program.entry, export: name, cell: program.entry + ':' + name, type } }
  const machine = createLinkedModuleStepper(program, port)
  const abrupt = format === 'portable-program/closed-linked-ordinary-abrupt/1'
  const internal = []
  for (let step; (step = machine.step());) {
    if (!abrupt) continue
    // Retain actual ordered target signals in local verification only: do
    // not recompute pending completions from the eventual public scalar.
    for (const signal of step.signals) {
      if (signal.module !== program.entry) continue
      if (signal.kind === 'bounded-ordinary-call') internal.push(...signal.events)
      if (signal.kind === 'observe') internal.push(['caller-observe', signal.module, signal.value.value])
      if (signal.kind === 'init' && signal.cell === port.exportRead.cell)
        internal.push(['caller-publish', signal.cell, signal.value.value])
    }
  }
  const observed = machine.result()
  if (observed.status !== 'ok' || observed.trace.length !== 1 ||
    observed.trace[0][0] !== program.entry || typeof observed.trace[0][1] !== 'number' ||
    typeof observed.output?.value !== 'number') throw Error('Unexpected closed Program outcome or effect')
  return { outcome: { result: observed.output.value, effects: [['observe', observed.trace[0][1]]] }, internal }
}

export function runOrdinaryProgramCut(bytes, reader) {
  return inspectOrdinaryProgramCutAdapter(bytes, reader).outcome
}
