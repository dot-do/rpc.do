import { compileProgram } from '../plan.mjs'

// This experiment parses TypeScript syntax. The owner validates inputs and
// approves the exact bytes of both revisions before accepting any RPC work.
export function program(rev = 'follow-up@1') {
  if (rev !== 'follow-up@1' && rev !== 'follow-up@2') throw Error('Unknown Program revision')
  const source = `async function followUp($: FollowUp): Promise<string> {
  const r: BuyerRequest = await $.request()
  const answer = await $.ai.reconnectRequest(r.note)
  if (answer.decision === 'declined') return 'closed'
  if (answer.decision !== 'dated') return '${rev === 'follow-up@1' ? 'review' : 'manual'}'
  await $.until(answer.day)
  const o = await $.opportunities.current(r.id)
  if (o.closed || !o.contactAllowed) return 'suppressed'
  return $.tasks.findOrCreate(r.id)
}`
  const compiled = compileProgram(source)
  return JSON.stringify({
    rev,
    reader: 'follow-up/1',
    format: 'program/1',
    schema: {
      input: { id: 'string', revision: 'integer', note: 'string' },
      output: 'string',
    },
    ...compiled,
  })
}
