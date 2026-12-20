import { checkAndEraseTypeScriptFixture } from './portable-ts.mjs'

export const sources = Object.freeze({
  './types.ts': 'export type Count = number;',
  './state.ts': 'import type { Count } from "./types.js";\n' +
    'declare function pause(flag: 0 | 1): Promise<void>;\n' +
    'declare function observe(value: Count): void;\n' +
    'export let count: Count = 1; observe(count); await pause(1); count = 8; observe(count);',
  './sibling.ts': 'declare function observe(value: number): void;\n' +
    'export const ready: number = 3; observe(ready);',
  './entry.ts': 'import { count as live } from "./state.js";\n' +
    'import { ready } from "./sibling.js";\n' +
    'declare function observe(value: number): void; observe(live); observe(live); observe(ready);',
})

export function emitTypedLinkedFixture() {
  const { entry, javascript } = checkAndEraseTypeScriptFixture(sources)
  return { entry, javascript }
}
