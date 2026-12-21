// Data-only ValidateAndApplyPropertyDescriptor. The inputs are already
// normalized sound descriptor records, never JS objects from user code.
// undefined is an admissible value, and does not mean an absent field.
export function validateAndApplyOwnedDataDescriptor(current, update, extensible = true) {
  if (!current && !extensible) return null
  if (current && !current.configurable) {
    if (update.configurable === true ||
        Object.hasOwn(update, 'enumerable') && update.enumerable !== current.enumerable) return null
    if (!current.writable && (update.writable === true ||
        Object.hasOwn(update, 'value') && !Object.is(update.value, current.value))) return null
  }
  return { ...(current ?? { value: undefined, writable: false, enumerable: false, configurable: false }), ...update }
}
