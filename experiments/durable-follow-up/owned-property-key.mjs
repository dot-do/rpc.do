// Internal translation-free PropertyKey domain. Compare the Values
// runSymbolScope local {mode,id,description} carrier: this lane also uses
// fresh object identity, but keeps metadata/registration private and does
// not admit the separate Symbol.for registry or external symbol handles.
export const ownedSymbolBinding = key => Array.isArray(key) && key.length === 2 &&
  key[0] === 'owned-symbol-key' && typeof key[1] === 'string' ? key[1] : null

export const propertyKeyIndex = primitive => typeof primitive === 'string' ? primitive :
  typeof primitive === 'number' && Number.isSafeInteger(primitive) ? String(primitive) : null

export function createOwnedPropertyKeys() {
  const owned = new WeakMap()
  let next = 0
  return {
    symbol(description) {
      if (typeof description !== 'string') throw TypeError('Invalid local symbol description')
      const token = Object.freeze({})
      owned.set(token, { mode: 'local', id: next++, description })
      return token
    },
    isSymbol: value => owned.has(value),
    resolve(value) {
      if (owned.has(value)) return value
      const primitive = propertyKeyIndex(value)
      if (primitive === null) throw TypeError('Invalid internal property key')
      return primitive
    },
    journal(value) {
      const symbol = owned.get(value)
      return symbol ? { kind: 'owned-symbol-key', id: symbol.id } : propertyKeyIndex(value)
    },
  }
}

// ECMA array-index names are canonical decimal strings less than
// 2^32−1. Input order is slot creation order from an admitted owned heap,
// never Reflect/object reflection over a host object.
export const ownArrayIndex = key => typeof key === 'string' &&
  /^(0|[1-9][0-9]{0,9})$/.test(key) && Number(key) < 4294967295 ? Number(key) : null

export function ordinaryOwnPropertyKeys(creationOrder, isSymbol) {
  const indices = [], strings = [], symbols = []
  for (const key of creationOrder) {
    if (typeof key === 'string') {
      const index = ownArrayIndex(key)
      if (index === null) strings.push(key)
      else indices.push([index, key])
    } else if (isSymbol(key)) symbols.push(key)
    else throw TypeError('Invalid owned key in creation order')
  }
  indices.sort(([a], [b]) => a - b)
  return [...indices.map(([, key]) => key), ...strings, ...symbols]
}
