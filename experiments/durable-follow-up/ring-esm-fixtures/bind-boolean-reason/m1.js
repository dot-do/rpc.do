import { val as hub } from './m0.js'; export let val = (await Promise.allSettled([Promise.reject(42), Promise.reject(7)]))[1].status === 'fulfilled'; observe(val);
