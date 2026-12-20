import { dirname } from 'node:path'
import ts from 'typescript'
import { lowerLinkedFixture } from './portable-esm.mjs'

const TS_VERSION = '5.9.3'
const virtualRoot = '/portable-esm-fixture/'
const methods = ['./entry.ts', './state.ts']
const typeModule = './types.ts'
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
export function compileTypeScriptFixture(sources) {
  if (ts.version !== TS_VERSION) {
    throw new FrontendError('compiler-configuration', 'Expected TypeScript ' + TS_VERSION)
  }
  if (!sources || !methods.every((name) => Object.hasOwn(sources, name)) ||
    !Object.entries(sources).every(([name, value]) =>
      [...methods, typeModule].includes(name) && typeof value === 'string' && value.length <= 2048)) {
    throw new FrontendError('compiler-input', 'Expected the bounded fixture module graph')
  }
  if (Object.values(sources).some((source) => /@ts-(?:nocheck|ignore|expect-error)|^\s*\/\/\/\s*</m.test(source))) {
    throw new FrontendError('compiler-input', 'Compiler directives are outside the fixture profile')
  }
  const files = new Map(Object.entries(sources).map(([name, value]) => [toPath(name), value]))
  const options = {
    strict: true,
    noEmit: true,
    types: [],
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    verbatimModuleSyntax: true,
    erasableSyntaxOnly: true,
    isolatedModules: true,
    noUncheckedSideEffectImports: true,
  }
  const lib = dirname(ts.getDefaultLibFilePath(options))
  const readFile = (file) => files.get(file) ??
    (dirname(file) === lib && /^lib\.[a-z0-9.]+\.d\.ts$/.test(file.slice(lib.length + 1))
      ? ts.sys.readFile(file) : undefined)
  const host = {
    ...ts.createCompilerHost(options),
    getCurrentDirectory: () => virtualRoot,
    realpath: (file) => file,
    directoryExists: (dir) => dir === virtualRoot.slice(0, -1) || dir === virtualRoot || dir === lib,
    getDirectories: () => [],
    fileExists: (file) => readFile(file) !== undefined,
    readFile,
    getSourceFile: (name, target) => {
      const source = readFile(name)
      return source === undefined ? undefined : ts.createSourceFile(name, source, target, true)
    },
    writeFile: () => { throw Error('Unexpected typecheck emit') },
    resolveModuleNames: (names, owner) => names.map((name) => {
      if (!['./entry.js', './state.js', './types.js'].includes(name)) return undefined
      return ts.resolveModuleName(name, owner, options, host).resolvedModule
    }),
  }
  const program = ts.createProgram([...files.keys()], options, host)
  diagnostics('typecheck', ts.getPreEmitDiagnostics(program))
  const emitted = new Map()
  for (const [file, source] of files) {
    const result = ts.transpileModule(source, {
      fileName: file,
      compilerOptions: { ...options, noEmit: false },
      reportDiagnostics: true,
    })
    diagnostics('emit', result.diagnostics)
    const name = './' + file.slice(virtualRoot.length).replace(/\.ts$/, '.js')
    if (name === './types.js') {
      const js = ts.createSourceFile(name, result.outputText, options.target, true, ts.ScriptKind.JS)
      const inert = js.statements.every((statement) =>
        ts.isExportDeclaration(statement) && !statement.moduleSpecifier &&
        statement.exportClause && ts.isNamedExports(statement.exportClause) &&
        statement.exportClause.elements.length === 0)
      // An explicit value import of an inert module is still a runtime graph edge;
      // preserve it in the caller's emitted JS, and let the runtime lowerer reject it.
      if (!inert) throw new FrontendError('runtime-profile', 'Type companion emits an observable runtime module')
    } else emitted.set(name, result.outputText)
  }
  try {
    const javascript = Object.fromEntries(emitted)
    return { javascript, plan: lowerLinkedFixture(javascript) }
  } catch (cause) {
    throw new FrontendError('runtime-profile', cause.message)
  }
}
