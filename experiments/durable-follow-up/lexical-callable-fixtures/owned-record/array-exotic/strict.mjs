const a = [10, 11, 12, 13];
Object.defineProperty(a, '1', {configurable:false});
observe(a.length);
Object.defineProperty(a,'length',{value:0,writable:false});
export const latest = a.length;
