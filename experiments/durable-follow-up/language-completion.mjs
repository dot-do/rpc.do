// Shared language data. Neither constructing nor selecting a completion
// authorizes a fixture delivery, creates an exception token, or runs a job.
export const normalCompletion = () => ({ kind: 'normal' })
export const returnCompletion = value => ({ kind: 'return', value })
export const throwCompletion = details => ({ kind: 'throw', ...details })

export function completeFinally(pending, cleanup) {
  return cleanup.kind === 'normal' ? pending : cleanup
}
