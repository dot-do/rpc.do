import { val as hub } from './m0.js'; export let val = (await Promise.allSettled([Promise.resolve(42), Promise.reject(7)]))[0].status === 'fulfilled'; observe(val);
