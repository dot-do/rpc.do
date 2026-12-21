// Runtime scalar information is independent of cell readiness and job outcome.
// The profile chooses which kinds may be exported; no object values are admitted.
export function moduleScalarType(value) {
  if (value === null) return 'null'
  if (typeof value === 'number' && Number.isFinite(value)) return 'number'
  if (typeof value === 'string' || typeof value === 'boolean') return typeof value
  return null
}

export function describeModuleScalar(value) {
  const kind = moduleScalarType(value)
  if (kind === null) throw Error('Invalid module scalar value')
  return { kind, value }
}
