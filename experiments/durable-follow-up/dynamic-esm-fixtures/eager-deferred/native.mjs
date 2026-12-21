const trace=[];
globalThis.observe=value=>trace.push(value);
const failure=process.argv[2]==='failure';
let entry;
try {
  ({latest:entry}=failure?await import('./failure/entry.mjs'):await import('./success/entry.mjs'));
} catch(error) {
  entry=error;
}
const {outcome}=failure?await import('./failure/requester.mjs'):await import('./success/requester.mjs');
console.log(JSON.stringify({trace,entry,target:failure?outcome:outcome.value}));
