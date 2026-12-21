# Quoted export names, profile 2

Module export names use exact decoded UTF-16 sequences. No locale collation
or Unicode normalization is applied. Local identifier admission is unchanged.
The profile admits nonempty, well-formed names of at most 32 code units,
excluding integer-only unsigned decimal property names.

[ECMA-262 (2026) Module Semantics](https://tc39.es/ecma262/2026/multipage/ecmascript-language-scripts-and-modules.html#sec-module-semantics)
rejects unpaired surrogates in string ModuleExportNames.
[ModuleNamespaceCreate](https://tc39.es/ecma262/2026/multipage/ordinary-and-exotic-objects-behaviours.html#sec-modulenamespacecreate)
sorts the export list lexicographically by code units. The portable keys
observation uses that sorted table rather than enumeration of its ordinary
internal object view. Native Node 26.9.0 otherwise reordered an experimental
numeric-name pair as `2,10` in `Object.keys`; those names now fail admission
rather than claiming matching native behavior. The maintained fixtures compare
ordinary, prefix, composed/decomposed, astral and private-use BMP names.
