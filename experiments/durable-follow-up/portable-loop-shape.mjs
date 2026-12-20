export const executionStepLimit = 2048

// Constrain backwards control flow to the compiler's flat, paired while
// expression-statement form. This is independent of stack-height admission.
export function admitLoops(rows, need) {
  const backEdges = new Set()
  const localJumps = new Set()
  const regions = []
  for (const [guard, row] of rows.entries()) {
    if (row?.[0] !== 'loopFalse') continue
    const exit = row[1]
    need(Number.isInteger(exit) && exit > guard + 2 && exit < rows.length && row.length === 2)
    const back = rows[exit - 1]
    need(back?.[0] === 'loopBack' && back.length === 2 &&
      Number.isInteger(back[1]) && back[1] >= 0 && back[1] < guard && !backEdges.has(exit - 1))
    const start = back[1]
    const parents = regions.filter((prior) => start < prior.exit)
    need(parents.length < 2 && parents.every((prior) => start > prior.guard && exit < prior.exit))
    regions.push({ start, guard, exit })
    backEdges.add(exit - 1)
  }
  // Guard order is depth-first. A jump belongs to the innermost admitted
  // interval containing its instruction, never merely the next exit.
  for (const [i, row] of rows.entries()) {
    const [op, target] = Array.isArray(row) ? row : []
    const scope = regions.findLast(({ start, exit }) => i >= start && i < exit)
    if (['&&', '||', 'ifFalse', 'jump'].includes(op))
      need(!scope && regions.every(({ start, exit }) => target <= start || target >= exit))
    if (!scope) continue
    const { start, guard: index, exit } = scope
    need(op !== 'callHelper')
      if (op === 'loopIfFalse') {
        const next = rows[i + 1]
        need(i > index && target < exit && rows[i].length === 2)
        if (next?.[0] === 'loopProtect') {
          const [, jump, kind, last] = next
          need(next.length === 4 && Number.isInteger(last) && last > i + 1 && target === last + 1 &&
            (kind === 'break' && jump === exit || kind === 'continue' && jump === start) &&
            ['loopResume', 'loopReturn', 'loopThrow'].includes(rows[last]?.[0]) && rows[last].length === 1)
          for (const cleanup of rows.slice(i + 2, last))
            need(!cleanup?.[0]?.startsWith('loop') &&
              !['&&', '||', 'ifFalse', 'jump', 'callHelper', 'return', 'throw'].includes(cleanup?.[0]))
          localJumps.add(last)
        } else {
          need(target === i + 2 && ['loopBreak', 'loopContinue'].includes(next?.[0]))
        }
        localJumps.add(i)
        localJumps.add(i + 1)
      }
      if (op === 'loopBreak' || op === 'loopContinue') {
        need(localJumps.has(i) && rows[i].length === 2 &&
          target === (op === 'loopBreak' ? exit : start))
      }
  }
  need(rows.every((row, i) => row?.[0] !== 'loopBack' || backEdges.has(i)))
  need(rows.every((row, i) => !['loopIfFalse', 'loopBreak', 'loopContinue', 'loopProtect', 'loopResume', 'loopReturn', 'loopThrow'].includes(row?.[0]) || localJumps.has(i)))
  return backEdges.size > 0
}

// Every admitted static section and helper range fits below this stride.
// Preserve the original static numeric ID for the first visit to a site.
const pauseStride = 256
export function pauseOccurrence(site, replies, settled = replies.length) {
  needSite(site)
  let previous = 0
  for (let i = 0; i < settled; i++) if (replies[i].step % pauseStride === site) previous++
  return site + pauseStride * previous
}
function needSite(site) {
  if (!Number.isInteger(site) || site < 0 || site >= pauseStride) throw Error('Pause instruction outside profile')
}
