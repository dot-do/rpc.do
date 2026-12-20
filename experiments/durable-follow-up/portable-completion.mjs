// Shared language-completion algebra. A suspension is a machine outcome,
// not a language completion; host/validation errors must never become throw.
const valueKinds = new Set(['normal', 'return', 'throw', 'break', 'continue'])

export function completion(kind, value) {
  if (!valueKinds.has(kind)) throw new Error('Invalid language completion')
  return kind === 'normal' ? { kind } : { kind, value }
}

export function handlerAccepts(pending, hasHandler) {
  return hasHandler && pending.kind === 'throw'
}

export function afterCleanup(pending, cleanup) {
  if (!valueKinds.has(pending.kind) || !valueKinds.has(cleanup.kind)) throw new Error('Expected language completion')
  return cleanup.kind === 'normal' ? pending : cleanup
}
