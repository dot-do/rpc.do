export const executionStepLimit = 2048

// Constrain backwards control flow to the compiler's flat, paired while
// expression-statement form. This is independent of stack-height admission.
export function admitLoops(rows, need) {
  const backEdges = new Set()
  const localJumps = new Set()
  let end = 0
  for (const [index, row] of rows.entries()) {
    if (row?.[0] !== 'loopFalse') continue
    const exit = row[1]
    need(Number.isInteger(exit) && exit > index + 2 && exit < rows.length && row.length === 2)
    const back = rows[exit - 1]
    need(back?.[0] === 'loopBack' && back.length === 2 &&
      Number.isInteger(back[1]) && back[1] >= end && back[1] < index)
    for (let i = back[1]; i < exit; i++) {
      const [op, target] = rows[i] ?? []
      need(!['&&', '||', 'ifFalse', 'jump', 'callHelper'].includes(op))
      if (op === 'loopIfFalse') {
        const next = rows[i + 1]
        need(i > index && target === i + 2 && target < exit && rows[i].length === 2 &&
          ['loopBreak', 'loopContinue'].includes(next?.[0]))
        localJumps.add(i)
        localJumps.add(i + 1)
      }
      if (op === 'loopBreak' || op === 'loopContinue') {
        need(localJumps.has(i) && rows[i].length === 2 &&
          target === (op === 'loopBreak' ? exit : back[1]))
      }
    }
    backEdges.add(exit - 1)
    end = exit
  }
  need(rows.every((row, i) => row?.[0] !== 'loopBack' || backEdges.has(i)))
  need(rows.every((row, i) => !['loopIfFalse', 'loopBreak', 'loopContinue'].includes(row?.[0]) || localJumps.has(i)))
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
