function current(a,b) { return a + b; }
function next(a,b) { return a + b; }
const base = { get fail() { observe(this.raw); throw 42; } };
const child = {__proto__:base};
(o => { o.raw = 8; })(child);
child.run = current;
observe(7);
observe(child.run((child.run = next, 1), child.fail));
export const latest = 99;
