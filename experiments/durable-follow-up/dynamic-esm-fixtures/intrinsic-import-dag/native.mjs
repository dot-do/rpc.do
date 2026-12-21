const trace=[]
globalThis.observe=n=>trace.push(n)
const failure=process.argv[2]==='failure'
const {latest}=failure?await import('./failure/entry.mjs'):await import('./success/entry.mjs')
console.log(JSON.stringify({trace,latest}))
