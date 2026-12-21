const o = {};
Object.defineProperty(o, 'locked', {value:7});
observe(o.locked);
o.locked = 7;
export const latest = o.locked;
