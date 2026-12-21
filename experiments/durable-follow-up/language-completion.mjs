// Shared language data. Neither constructing nor selecting a completion
// authorizes a fixture delivery, creates an exception token, or runs a job.
export const normalCompletion = () => ({ kind: 'normal' })
export const returnCompletion = value => ({ kind: 'return', value })
export const throwCompletion = details => ({ kind: 'throw', ...details })

export function completeFinally(pending, cleanup) {
  return cleanup.kind === 'normal' ? pending : cleanup
}

// Match semantic kinds/payloads only. Callers must separately establish
// that the completion came from their live frame or admitted fixture.
export function selectCatchBinding(completion, accepts, admitsValue) {
  return completion && accepts(completion) && admitsValue(completion.value)
    ? { value: completion.value } : undefined
}

export function selectCatchValue(completion, accepts) {
  return selectCatchBinding(completion, accepts, Number.isSafeInteger)
}

export const controlCompletion = (kind, target) => target === undefined ? { kind } : { kind, target }
