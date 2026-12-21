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
