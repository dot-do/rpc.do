// Authored native control. Bun's transpiler rejects this constant write
// statically, but an ECMAScript runtime evaluates the RHS before throwing.
const tape=[]
const labels=[]
async function run(cell) {
  try {
    const cell=7
    cell=await (async () => { labels.push('rhs'); return 8 })()
    return cell
  } catch(error) {
    if (!(error instanceof TypeError)) throw error
    tape.push(cell)
    return 99
  } finally { tape.push(cell) }
}
process.stdout.write(JSON.stringify({value:await run(4),tape,labels}))
