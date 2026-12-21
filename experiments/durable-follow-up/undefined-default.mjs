// Shared binding default selection. Exhaustion is represented by a missing
// argument/iterator result before calling this operation, not by a fake value.
export const withUndefinedBindingDefault = (value, initialize) =>
  value === undefined ? initialize() : value
