const seen = []
globalThis.observe = value => seen.push(value)
const loaders = { success: () => import('./success/entry.mjs'), rejection: () => import('./rejection/entry.mjs') }
try { console.log(JSON.stringify({ status:'ok', result:(await loaders[process.argv[2]]()).latest, seen })) }
catch (rejection) { console.log(JSON.stringify({ status:'PromiseRejection', rejection, seen })) }
