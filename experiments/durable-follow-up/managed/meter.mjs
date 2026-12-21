import { createInterface } from 'node:readline'

const counts = ['statements', 'errors', 'rowsRead', 'rowsWritten']
const tag = 'DO_METER '

// Like datasets.do's bench/intervals.mjs, count overlapping handler time
// only once per object. This fixture has one owner and one registry. Cold
// starts contribute work and time but are not extra calls.
function summary(events) {
  const result = {
    calls: 0,
    methods: {},
    failures: 0,
    coldStarts: 0,
    handlerMs: 0,
    statements: 0,
    errors: 0,
    rowsRead: 0,
    rowsWritten: 0,
  }
  let through = 0
  for (const event of events.sort((a, b) => a.start - b.start)) {
    const { start, end, method } = event
    result.handlerMs += Math.max(0, end - Math.max(start, through))
    through = Math.max(through, end)
    if (method === 'constructor') result.coldStarts++
    else {
      result.calls++
      result.methods[method] = (result.methods[method] ?? 0) + 1
    }
    if (!event.ok) result.failures++
    for (const k of counts) result[k] += event[k]
  }
  return result
}

// Reuse the meter across Miniflare restarts. Take snapshots at quiescent
// boundaries. Each span is attributed to the step in which it completed.
export function meter() {
  const events = []
  const marks = new WeakMap()
  let invalid = false
  function handleRuntimeStdio(stdout, stderr) {
    for (const input of [stdout, stderr]) {
      createInterface({ input, crlfDelay: Infinity }).on('line', (line) => {
        const at = line.indexOf(tag)
        if (at < 0) return
        try {
          const event = JSON.parse(line.slice(at + tag.length, line.lastIndexOf('}') + 1))
          if (
            !['owner', 'registry'].includes(event.kind) ||
            typeof event.method !== 'string' ||
            !/^[a-zA-Z][a-zA-Z0-9]*$/.test(event.method) ||
            typeof event.ok !== 'boolean' ||
            !['start', 'end', ...counts].every((k) => Number.isSafeInteger(event[k]) && event[k] >= 0) ||
            event.end < event.start
          )
            invalid = true
          else events.push(Object.freeze(event))
        } catch {
          invalid = true
        }
      })
    }
  }
  function spans(before) {
    if (invalid) throw Error('Invalid DO meter trace')
    if (before !== undefined && !marks.has(before)) throw Error('Unknown DO meter snapshot')
    return events.slice(marks.get(before) ?? 0)
  }
  function snapshot(before) {
    const group = spans(before)
    const result = {
      owner: summary(group.filter((e) => e.kind === 'owner')),
      registry: summary(group.filter((e) => e.kind === 'registry')),
    }
    marks.set(result, events.length)
    return result
  }
  return { handleRuntimeStdio, snapshot, spans }
}
