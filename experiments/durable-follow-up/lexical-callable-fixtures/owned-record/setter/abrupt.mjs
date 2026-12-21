const base = { set value(v) { this.raw = v; throw 42; } };
const child = {__proto__:base};
(o => { o.raw = 1; })(child);
observe(7);
observe(child.value = 9);
export const latest = child.raw;
