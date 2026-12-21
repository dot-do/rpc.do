const first = await import('./bad.mjs').catch(err => err);
const second = await import('./bad.mjs').catch(err => err);
const third = await import('./other.mjs').catch(err => err);
observe(first === second);
observe(first === third);
const good = await import('./good.mjs').catch(err => err);
const again = await import('./good.mjs').catch(err => err);
observe(good === again);
