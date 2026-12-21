observe(1);
const [first, second] = await Promise.all([
  import('./target.mjs').catch(err => err),
  import('./target.mjs').catch(err => err),
]);
observe(first === second);
