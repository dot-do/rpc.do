import { dirname } from 'node:path'
import ts from 'typescript'
import { lowerLinkedFixture } from './portable-esm.mjs'

const TS_VERSION = '5.9.3'
const virtualRoot = '/portable-esm-fixture/'
const toJavaScript = (file) => file.replace(/(\.m?)ts$/, '$1js')
const toTypeScript = (file) => file.replace(/(\.m?)js$/, '$1ts')
const entryPattern = /^\.\/(?:entry|state|sibling|types)\.m?js$/
const toPath = (name) => virtualRoot + name.slice(2)

export class FrontendError extends Error {
  constructor(phase, message, codes = []) {
    super(message)
    this.phase = phase
    this.codes = codes
  }
}

function diagnostics(phase, items) {
  if (!items.length) return
  throw new FrontendError(phase, items.map((d) =>
    ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('\n'),
  items.map(({ code }) => code))
}

/**
 * Closed TS frontend. The compiler reads only this fixed graph and its own
 * type declarations. Runtime linking still belongs to the independent ESM
 * lowerer. No file URL, user tsconfig, plugin, transform or JS evaluation.
 */
export const dynamicImportProfile = 'typed-entry-literal-imports/1'
export const explicitEmitProfile = 'ts-5.9.3-program-emit/1'

export function checkAndEraseTypeScriptFixture(sources, { emitProfile, dynamicProfile } = {}) {
  if (emitProfile !== undefined && emitProfile !== explicitEmitProfile) {
    throw new FrontendError('compiler-input', 'Unknown TypeScript emit profile')
  }
  const programEmit = emitProfile === explicitEmitProfile
  if (dynamicProfile !== undefined && dynamicProfile !== dynamicImportProfile) {
    throw new FrontendError('compiler-input', 'Unknown dynamic import profile')
  }
  const includeDynamic = dynamicProfile === dynamicImportProfile
  if (ts.version !== TS_VERSION) {
    throw new FrontendError('compiler-configuration', 'Expected TypeScript ' + TS_VERSION)
  }
  if (sources && Object.keys(sources).some((name) => /\.(?:cts|cjs)$/.test(name))) {
    throw new FrontendError('compiler-input', 'CommonJS files are outside the portable ESM profile')
  }
  const extension = sources && Object.hasOwn(sources, './entry.mts') ? 'mts' : 'ts'
  const methods = ['entry', 'state'].map((name) => './' + name + '.' + extension)
  const typeModule = './types.' + extension
  const siblingModule = './sibling.' + extension
  const entry = toJavaScript(methods[0])
  const typeOutput = toJavaScript(typeModule)
  const outputNames = [...methods, siblingModule, typeModule].map(toJavaScript)
  const missingTarget = toJavaScript('./missing.' + extension)
  const declaration = './missing.d.' + extension
  const sourceNames = includeDynamic ? [...methods, siblingModule, typeModule, declaration]
    : [...methods, siblingModule, typeModule]
  if (!sources || !methods.every((name) => Object.hasOwn(sources, name)) ||
    !Object.entries(sources).every(([name, value]) =>
      sourceNames.includes(name) && typeof value === 'string' && value.length <= 2048)) {
    throw new FrontendError('compiler-input', 'Expected a same-extension bounded .ts or .mts fixture graph')
  }
  if (Object.values(sources).some((source) => /@ts-(?:nocheck|ignore|expect-error)|^\s*\/\/\/\s*</m.test(source))) {
    throw new FrontendError('compiler-input', 'Compiler directives are outside the fixture profile')
  }
  const files = new Map(Object.entries(sources).map(([name, value]) => [toPath(name), value]))
  const options = {
    strict: true,
    noEmit: !programEmit,
    types: [],
    lib: ['lib.es2022.d.ts'],
    libReplacement: false,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    verbatimModuleSyntax: !programEmit,
    erasableSyntaxOnly: !programEmit,
    isolatedModules: !programEmit,
    preserveConstEnums: programEmit ? false : undefined,
    noEmitOnError: true,
    sourceMap: true,
    inlineSources: true,
    noUncheckedSideEffectImports: true,
  }
  const defaultLib = ts.getDefaultLibFilePath(options)
  const lib = dirname(defaultLib)
  const bundledDeclarationReads = new Set()
  const readFile = (file) => {
    if (files.has(file)) return files.get(file)
    const name = file.slice(lib.length + 1)
    if (dirname(file) !== lib || !/^lib\.[a-z0-9.]+\.d\.ts$/.test(name)) return undefined
    const result = ts.sys.readFile(file)
    if (result !== undefined) bundledDeclarationReads.add(name)
    return result
  }
  const host = {
    getDefaultLibFileName: () => defaultLib,
    getDefaultLibLocation: () => lib,
    getCurrentDirectory: () => virtualRoot,
    getCanonicalFileName: (name) => name,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
    directoryExists: (dir) => dir === virtualRoot.slice(0, -1) || dir === virtualRoot || dir === lib,
    getDirectories: () => [],
    fileExists: (file) => readFile(file) !== undefined,
    readFile,
    getSourceFile: (name, target) => {
      const source = readFile(name)
      return source === undefined ? undefined : ts.createSourceFile(name, source, target, true)
    },
    writeFile: () => { throw Error('Unexpected typecheck emit') },
    resolveTypeReferenceDirectives: (names) => names.map(() => undefined),
    resolveModuleNames: (names, owner) => names.map((name) => {
      if (!files.has(owner)) return undefined
      if (includeDynamic && name === missingTarget && files.has(toPath(declaration))) {
        return { resolvedFileName: toPath(declaration),
          extension: extension === 'mts' ? ts.Extension.Dmts : ts.Extension.Dts,
          isExternalLibraryImport: false }
      }
      if (!outputNames.includes(name)) return undefined
      const resolvedFileName = toPath(toTypeScript(name))
      if (!files.has(resolvedFileName)) return undefined
      return { resolvedFileName, extension: extension === 'mts' ? ts.Extension.Mts : ts.Extension.Ts,
        isExternalLibraryImport: false }
    }),
  }
  const sourceEdges = []
  const typeQueryEdges = []
  for (const [file, source] of files) {
    for (const edge of staticEdges(file, source, ts.ScriptKind.TS)) {
      const resolved = host.resolveModuleNames([edge.specifier], file)[0]?.resolvedFileName
      sourceEdges.push({
        ...edge,
        from: './' + file.slice(virtualRoot.length),
        resolvedSource: resolved ? './' + resolved.slice(virtualRoot.length) : null,
      })
    }
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TS)
    const inspectTypeQueries = (node) => {
      if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) &&
          ts.isStringLiteral(node.argument.literal)) {
        const specifier = node.argument.literal.text
        const resolved = host.resolveModuleNames([specifier], file)[0]?.resolvedFileName
        typeQueryEdges.push({ from: './' + file.slice(virtualRoot.length), specifier,
          resolvedSource: resolved ? './' + resolved.slice(virtualRoot.length) : null })
      }
      ts.forEachChild(node, inspectTypeQueries)
    }
    inspectTypeQueries(tree)
  }
  const program = ts.createProgram([...files.keys()], options, host)
  diagnostics('syntax', program.getSyntacticDiagnostics())
  diagnostics('typecheck', ts.getPreEmitDiagnostics(program))
  if (includeDynamic && sourceEdges.some((e) => e.specifier === missingTarget && e.kind !== 'type-declaration')) {
    throw new FrontendError('runtime-profile', 'A checker-only missing module cannot be a static runtime dependency')
  }
  const emitted = new Map()
  const sourceMaps = new Map()
  const capture = (file, output) => {
    const name = './' + file.slice(virtualRoot.length)
    if (file.startsWith(virtualRoot) && outputNames.some((filename) => name === filename + '.map')) {
      sourceMaps.set(name.slice(0, -4), output)
      return
    }
    if (!file.startsWith(virtualRoot) || !outputNames.includes(name)) {
      throw new FrontendError('emit', 'Unexpected TypeScript output: ' + file)
    }
    emitted.set(name, output)
  }
  if (programEmit) {
    // Real whole-program TS emit is required to inline const enums; the
    // isolated transpiler intentionally does not have this behavior.
    const result = program.emit(undefined, capture)
    diagnostics('emit', result.diagnostics)
    if (result.emitSkipped) throw new FrontendError('emit', 'TypeScript skipped program emit')
  } else {
    for (const [file, source] of files) {
      if (file === toPath(declaration)) continue
      const result = ts.transpileModule(source, {
        fileName: file,
        compilerOptions: { ...options, noEmit: false },
        reportDiagnostics: true,
      })
      diagnostics('emit', result.diagnostics)
      const outputName = toJavaScript(file)
      capture(outputName, result.outputText)
      if (result.sourceMapText) capture(outputName + '.map', result.sourceMapText)
    }
  }
  if (emitted.has(typeOutput)) {
    const js = ts.createSourceFile(typeOutput, emitted.get(typeOutput), options.target, true, ts.ScriptKind.JS)
    const inert = js.statements.every((statement) =>
      ts.isExportDeclaration(statement) && !statement.moduleSpecifier &&
      statement.exportClause && ts.isNamedExports(statement.exportClause) &&
      statement.exportClause.elements.length === 0)
    if (!inert) throw new FrontendError('runtime-profile', 'Type companion emits an observable runtime module')
  }

  if (programEmit) {
    // Non-verbatim emit may elide implicit imports. This fixture contract does
    // not grant that authority: require every non-explicit-type edge, in order,
    // to survive before the runtime profile can see the artifact.
    for (const [name, source] of emitted) {
      const authored = sourceEdges.filter((e) => e.from === toTypeScript(name) &&
        e.kind !== 'type-declaration')
      const key = (e) => e.syntax + ':' + e.specifier
      const required = authored.map(key)
      const actual = staticEdges(name, source, ts.ScriptKind.JS).map(key)
      if (JSON.stringify(required) !== JSON.stringify(actual)) {
        throw new FrontendError('emit-policy', 'Declare erased dependencies explicitly as type-only: ' + name)
      }
    }
  }

  // A report of static edges after emit, not ESM linking or an analysis of
  // dynamic imports. Keep reachable empty modules: evaluating a dependency
  // is distinct from importing a value from it.
  const reachable = new Set()
  const emittedEdges = []
  const dynamicEdges = []
  const visit = (name) => {
    if (reachable.has(name) || !emitted.has(name)) return
    reachable.add(name)
    for (const edge of staticEdges(name, emitted.get(name), ts.ScriptKind.JS)) {
      emittedEdges.push({ ...edge, from: name })
      visit(edge.specifier)
    }
    for (const specifier of dynamicRequests(name, emitted.get(name))) {
      if (!includeDynamic) {
        throw new FrontendError('runtime-profile', 'Dynamic requests require the explicit literal import profile')
      }
      if (name !== entry || ![toJavaScript(methods[1]), missingTarget].includes(specifier)) {
        throw new FrontendError('runtime-profile', 'Unsupported literal dynamic module request')
      }
      dynamicEdges.push({ from: name, specifier, bundled: emitted.has(specifier),
        checkerOnly: specifier === missingTarget && files.has(toPath(declaration)) })
      visit(specifier)
    }
  }
  visit(entry)
  const javascript = Object.fromEntries([...emitted].filter(([name]) => reachable.has(name)))
  return { entry, javascript, sourceMaps: Object.fromEntries(sourceMaps), sourceEdges, typeQueryEdges, emittedEdges, dynamicEdges,
    semanticInputs: { virtualSources: [...files.keys()].map((file) => './' + file.slice(virtualRoot.length)).sort(),
      bundledDeclarations: [...bundledDeclarationReads].sort() },
    emitProfile: emitProfile ?? 'ts-5.9.3-erasable/1' }
}

export const typedModuleArtifactFormat = 'portable-emitted-esm-source/1'
export const typedCheckerGraphFormat = 'portable-typescript-checker-graph/1'
export const typedDiagnosticsFormat = 'portable-typescript-diagnostics/1'

/**
 * The linker receives only the emitted ESM source map and its entry ID.
 * Checker and diagnostic artifacts are optional local evidence, not part
 * of invocation identity or something a runtime should interpret.
 */
export function emitTypeScriptModuleArtifact(sources, options) {
  const checked = checkAndEraseTypeScriptFixture(sources, options)
  return {
    moduleArtifact: Object.freeze({
      format: typedModuleArtifactFormat,
      entry: checked.entry,
      javascript: Object.freeze({ ...checked.javascript }),
    }),
    checkerGraph: {
      format: typedCheckerGraphFormat,
      compiler: 'typescript@' + TS_VERSION,
      emitProfile: checked.emitProfile,
      sourceEdges: checked.sourceEdges,
      typeQueryEdges: checked.typeQueryEdges,
      checkerOnlyDynamicContracts: checked.dynamicEdges.filter((edge) => edge.checkerOnly),
      semanticInputs: checked.semanticInputs,
    },
    diagnostics: {
      format: typedDiagnosticsFormat,
      sourceMaps: checked.sourceMaps,
    },
  }
}

export function compileTypeScriptFixture(sources, options) {
  const frontend = checkAndEraseTypeScriptFixture(sources, options)
  try {
    return { ...frontend, plan: lowerLinkedFixture(frontend.javascript) }
  } catch (cause) {
    const failure = new FrontendError('runtime-profile', cause.message)
    if (cause.generated) {
      failure.generated = cause.generated
      failure.source = exactSourceToken(frontend, sources, cause.generated)
    }
    throw failure
  }
}

/** 1-based, UTF-16 token position or null. No nearest-segment guesses. */
export function exactSourceToken(frontend, sources, generated) {
  try {
    const { file, line, column } = generated
    if (!entryPattern.test(file) ||
      !Number.isSafeInteger(line) || !Number.isSafeInteger(column) || line < 1 || column < 1) return null
    const logicalSource = toTypeScript(file)
    const original = sources[logicalSource]
    const javascript = frontend.javascript[file]
    const raw = JSON.parse(frontend.sourceMaps[file])
    if (typeof original !== 'string' || typeof javascript !== 'string' ||
      raw.version !== 3 || raw.file !== file.slice(2) || raw.sourceRoot !== '' ||
      raw.sources?.length !== 1 || raw.sources[0] !== logicalSource.slice(2) ||
      raw.sourcesContent?.length !== 1 || raw.sourcesContent[0] !== original ||
      typeof raw.mappings !== 'string' || raw.mappings.length > 65_536) return null
    const decoder = ts.decodeMappings(raw.mappings)
    const at = [...decoder].filter((point) =>
      point.generatedLine === line - 1 && point.generatedCharacter === column - 1)
    if (decoder.error || at.length !== 1 || at[0].sourceIndex !== 0 ||
      !Number.isSafeInteger(at[0].sourceLine) || !Number.isSafeInteger(at[0].sourceCharacter)) return null
    const { sourceLine, sourceCharacter } = at[0]
    const jsToken = tokenAt(javascript, line - 1, column - 1)
    const sourceToken = tokenAt(original, sourceLine, sourceCharacter)
    if (!jsToken || !sourceToken || jsToken[0] !== sourceToken[0] || jsToken[1] !== sourceToken[1]) return null
    return { file: logicalSource, line: sourceLine + 1, column: sourceCharacter + 1,
      token: sourceToken[1], precision: 'exact-token-start' }
  } catch {
    return null
  }
}

function tokenAt(text, line, column) {
  if (line < 0 || column < 0) return null
  const starts = ts.computeLineStarts(text)
  if (line >= starts.length || starts[line] + column >= (starts[line + 1] ?? text.length)) return null
  const pos = starts[line] + column
  const scanner = ts.createScanner(ts.ScriptTarget.ESNext, true, ts.LanguageVariant.Standard, text)
  for (let kind = scanner.scan(); kind !== ts.SyntaxKind.EndOfFileToken; kind = scanner.scan()) {
    const start = scanner.getTokenStart()
    if (start === pos) return [kind, scanner.getTokenText()]
    if (start > pos) return null
  }
  return null
}

function staticEdges(file, source, kind) {
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.ESNext, true, kind)
  return ast.statements.flatMap((decl) => {
    if ((!ts.isImportDeclaration(decl) && !ts.isExportDeclaration(decl)) ||
      !decl.moduleSpecifier || !ts.isStringLiteral(decl.moduleSpecifier)) return []
    const isImport = ts.isImportDeclaration(decl)
    const clause = isImport ? decl.importClause : decl
    const list = isImport ? clause?.namedBindings : clause.exportClause
    const named = list && (ts.isNamedImports(list) || ts.isNamedExports(list))
    const label = clause?.isTypeOnly ? 'type-declaration'
      : named && list.elements.some((item) => item.isTypeOnly) ? 'inline-types'
      : !clause || named && !list.elements.length && !(isImport && clause.name)
        ? 'effect-only' : 'value'
    return [{ specifier: decl.moduleSpecifier.text, syntax: isImport ? 'import' : 'export', kind: label }]
  })
}

// Enumerate only the bounded entry-level request form, without executing code
// or evaluating computed specifiers.
function dynamicRequests(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS)
  const requests = []
  function visit(node) {
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const awaiting = node.parent
      const decl = awaiting?.parent
      const list = decl?.parent
      if (node.arguments.length !== 1 || !ts.isStringLiteral(node.arguments[0]) ||
          !awaiting || !ts.isAwaitExpression(awaiting) ||
          !decl || !ts.isVariableDeclaration(decl) || decl.initializer !== awaiting ||
          !list || !ts.isVariableDeclarationList(list) || !(list.flags & ts.NodeFlags.Const) ||
          !list.parent || !ts.isVariableStatement(list.parent) || list.parent.parent !== tree) {
        throw new FrontendError('runtime-profile', 'Expected an awaited literal entry-level dynamic import')
      }
      requests.push(node.arguments[0].text)
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  return requests
}
