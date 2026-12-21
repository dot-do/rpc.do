import { validateAndApplyOwnedDataDescriptor } from './owned-data-descriptor.mjs'

// Portable extraction of the descending-deletion/late-lock recurrence
// in Values d992ea7/aa39d3b. Slot Get only reads admitted descriptors;
// applying the returned delete plan remains the owned heap's job.
export function reduceOwnedArrayLength(current, update, descriptorAt) {
  const wanted = validateAndApplyOwnedDataDescriptor(current, update)
  if (!wanted) return { ok: false, descriptor: current, deleted: [] }
  if (wanted.value >= current.value) return { ok: true, descriptor: wanted, deleted: [] }
  const deleted = []
  for (let index = current.value - 1; index >= wanted.value; index--) {
    const slot = descriptorAt(index)
    if (slot?.configurable === false)
      return { ok: false, descriptor: { ...wanted, value: index + 1 }, deleted }
    if (slot) deleted.push(index)
  }
  return { ok: true, descriptor: wanted, deleted }
}
