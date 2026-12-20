// Shared Function boundary; no transport or host callbacks.
export function isPortScalar(value) {
  return value === null || typeof value === 'boolean' ||
    typeof value === 'string' && value.length <= 128 ||
    typeof value === 'number' && Number.isFinite(value) && !Object.is(value, -0)
}

export function observeScalar(tape, value, need) {
  need(isPortScalar(value) && tape.length < 32)
  tape.push(value)
}

export function finishFunction(result, observations, need) {
  if (result.kind === 'return' || result.kind === 'throw') need(isPortScalar(result.value))
  return { result, observations }
}
