const parent = {};
parent.inherited = 6;
const o = {__proto__:parent};
o.own = 2;
Object.preventExtensions(o);
o.own = 4;
observe(o.own);
Object.defineProperty(o,'fresh',{value:7});
export const latest = o.own;
