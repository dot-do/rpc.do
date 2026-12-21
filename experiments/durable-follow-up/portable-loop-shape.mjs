import { completion } from './portable-completion.mjs'

export const executionStepLimit = 2048
export const loopNestingLimit = 8
export const validLoopLabel = (name) => typeof name === 'string' && /^[A-Za-z_$][A-Za-z0-9_$]{0,31}$/.test(name)

export function makeLoopPending([, target, kind, , label], capture) {
  if (kind === 'return' || kind === 'throw') return {record:completion(kind,target === 'cell' ? capture : target),target:null}
  return { record: completion(kind, null), target, ...(label === undefined ? {} : { label }) }
}

function resolveLoopDestination(scope, label, need) {
  need(validLoopLabel(label))
  while (scope && scope.label !== label) scope = scope.parent
  need(scope)
  return scope
}

// Validate paired while intervals independently of operand-stack admission.
export function admitLoops(rows, need) {
  const backEdges = new Set()
  const localJumps = new Set()
  const regions = []
  const enclosing = []
  for (const [guard, row] of rows.entries()) {
    if (row?.[0] !== 'loopFalse') continue
    const [, exit, label] = row
    need(Number.isInteger(exit) && exit > guard + 2 && exit < rows.length &&
      (row.length === 2 || row.length === 3 && validLoopLabel(label)))
    const back = rows[exit - 1]
    need(back?.[0] === 'loopBack' && back.length === 2 &&
      Number.isInteger(back[1]) && back[1] >= 0 && back[1] < guard && !backEdges.has(exit - 1))
    const start = back[1]
    // A legitimate child begins strictly after its parent's guard and ends
    // strictly before the parent's back edge has been passed. Disjoint siblings
    // pop their preceding scope. By induction the immediate parent suffices:
    // every remaining ancestor already contains the immediate parent's body.
    while (enclosing.length && start >= enclosing.at(-1).exit) enclosing.pop()
    const parent = enclosing.at(-1)
    need(enclosing.length < loopNestingLimit &&
      (!parent || (start > parent.guard && exit < parent.exit)))
    need(label === undefined || enclosing.every((scope) => scope.label !== label))
    const region = { start, guard, exit, label, parent }
    enclosing.push(region)
    regions.push(region)
    backEdges.add(exit - 1)
  }
  // The guard scan establishes strictly increasing headers and laminar
  // intervals. Sweeping headers and exits therefore gives exactly the
  // innermost lexical owner for each instruction, including descendants.
  const owners = []
  enclosing.length = 0
  let nextHeader = 0
  for (let i = 0; i < rows.length; i++) {
    while (enclosing.length && i === enclosing.at(-1).exit) enclosing.pop()
    if (regions[nextHeader]?.start === i) enclosing.push(regions[nextHeader++])
    owners[i] = enclosing.at(-1)
  }
  for (const [i, row] of rows.entries()) {
    const [op, target] = Array.isArray(row) ? row : []
    const scope = owners[i]
    if (['&&', '||', '??', 'ifFalse', 'jump'].includes(op))
      need(!scope && regions.every(({ start, exit }) => target <= start || target >= exit))
    if (!scope) continue
    const { guard: index, exit } = scope
    need(op !== 'callHelper')
    if (op === 'loopIfFalse') {
      const next = rows[i + 1]
      need(i > index && target < exit && rows[i].length === 2 && owners[i + 1] === scope &&
        (owners[target] === scope || regions.some((region) => region.start === target)))
      if (next?.[0] === 'loopProtect') {
        const [, jump, kind, last] = next
        need(next.length === 4 || next.length === 5)
        const destination = next.length === 5 ? resolveLoopDestination(scope, next[4], need) : scope
        need(Number.isInteger(last) && last > i + 1 && target === last + 1 && owners[last] === scope)
        if (kind === 'return' || kind === 'throw') {
          const override = rows[last]
          need(next.length === 4 && (jump === 'cell' || jump === null || typeof jump === 'boolean' ||
            Number.isInteger(jump) && jump >= 0 && jump <= 999999) &&
            override?.[0] === 'loopOverride' && override.length === 3 &&
            (override[2] === 'break' && override[1] === scope.exit ||
             override[2] === 'continue' && override[1] === scope.start))
        } else need((kind === 'break' && jump === destination.exit || kind === 'continue' && jump === destination.start) &&
          ['loopResume', 'loopReturn', 'loopThrow'].includes(rows[last]?.[0]) && rows[last].length === 1)
        for (const cleanup of rows.slice(i + 2, last))
          need(!cleanup?.[0]?.startsWith('loop') &&
            !['&&', '||', '??', 'ifFalse', 'jump', 'callHelper', 'return', 'throw'].includes(cleanup?.[0]))
        localJumps.add(last)
      } else {
        need(target === i + 2 && ['loopBreak', 'loopContinue'].includes(next?.[0]))
      }
      localJumps.add(i)
      localJumps.add(i + 1)
    }
    if (op === 'loopBreak' || op === 'loopContinue') {
      need(row.length === 2 || row.length === 3)
      const destination = row.length === 3 ? resolveLoopDestination(scope, row[2], need) : scope
      need(localJumps.has(i) && target === (op === 'loopBreak' ? destination.exit : destination.start))
    }
  }
  need(rows.every((row, i) => row?.[0] !== 'loopBack' || backEdges.has(i)))
  need(rows.every((row, i) => !['loopIfFalse', 'loopBreak', 'loopContinue', 'loopOverride', 'loopProtect', 'loopResume', 'loopReturn', 'loopThrow'].includes(row?.[0]) || localJumps.has(i)))
  return backEdges.size > 0
}

// Every admitted static section and helper range fits below this stride.
// Preserve the original static numeric ID for the first visit to a site.
export const reservedRaceStep = 1 << 20
const pauseStride = 256
export function pauseOccurrence(site, replies, settled = replies.length) {
  needSite(site)
  let previous = 0
  for (let i = 0; i < settled; i++) if (replies[i].step < reservedRaceStep && replies[i].step % pauseStride === site) previous++
  return site + pauseStride * previous
}
function needSite(site) {
  if (!Number.isInteger(site) || site < 0 || site >= pauseStride) throw Error('Pause instruction outside profile')
}
