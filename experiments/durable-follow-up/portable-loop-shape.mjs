export const executionStepLimit = 2048

// Constrain backwards control flow to the compiler's flat, paired while
// expression-statement form. This is independent of stack-height admission.
export function admitLoops(rows, need) {
  const backEdges = new Set()
  let end = 0
  for (const [index, row] of rows.entries()) {
    if (row?.[0] !== 'loopFalse') continue
    const exit = row[1]
    need(Number.isInteger(exit) && exit > index + 2 && exit < rows.length && row.length === 2)
    const back = rows[exit - 1]
    need(back?.[0] === 'loopBack' && back.length === 2 &&
      Number.isInteger(back[1]) && back[1] >= end && back[1] < index)
    for (const op of rows.slice(back[1], exit).map((instruction) => instruction?.[0]))
      need(!['&&', '||', 'ifFalse', 'jump', 'await', 'callHelper'].includes(op))
    backEdges.add(exit - 1)
    end = exit
  }
  need(rows.every((row, i) => row?.[0] !== 'loopBack' || backEdges.has(i)))
  return backEdges.size > 0
}
