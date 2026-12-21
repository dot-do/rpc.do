const trace = [];
globalThis.observe = value => trace.push(value);
const failure = process.argv[2] === 'tailtdz';
const { latest } = failure ? await import('./tailtdz/deferred.mjs') : await import('./rootsuccess/deferred.mjs');
const { outcome } = failure ? await import('./tailtdz/importleft.mjs') : await import('./rootsuccess/importleft.mjs');
console.log(JSON.stringify({trace, latest, target: failure ? outcome.name : outcome.latest}));
