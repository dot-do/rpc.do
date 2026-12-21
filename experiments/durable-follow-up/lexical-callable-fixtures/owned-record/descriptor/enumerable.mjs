const o = {};
Object.defineProperty(o, 'locked', {value:7});
observe(o.locked);
Object.defineProperty(o, 'locked', {enumerable:true});
export const latest = o.locked;
