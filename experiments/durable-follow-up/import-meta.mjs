// ECMA-262 (2026), Meta Properties Runtime Semantics: per-module lazily
// initialized object, whose properties are supplied by the chosen host.
// https://tc39.es/ecma262/2026/multipage/ecmascript-language-expressions.html#sec-meta-properties-runtime-semantics-evaluation
//
// This profile's host is a logical bundle, never a URL loader. The sole
// admitted property is a synthesized logical URL; no host path can enter.
export function createImportMetaRegistry() {
  const records = new Map()
  function get(id) {
    if (!/^\.\/[a-z][a-z0-9]{0,23}\.m?js$/.test(id)) throw Error('Invalid logical bundle module')
    if (!records.has(id)) {
      const record = Object.create(null)
      record.url = 'bundle:/' + id.slice(2)
      records.set(id, record)
    }
    return records.get(id)
  }
  return {
    readUrl: (id) => get(id).url,
    same: (left, right) => get(left) === get(right),
  }
}
