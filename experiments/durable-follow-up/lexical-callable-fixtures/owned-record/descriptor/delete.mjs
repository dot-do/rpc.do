const o = {};
Object.defineProperty(o, 'locked', {value:7});
observe(o.locked);
delete o.locked;
export const latest = o.locked;
