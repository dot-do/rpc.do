function calc(a, b) { return a + b + this.level; }
const base = {};
(o => { o.level = 5; })(base);
base.run = calc;
const child = {__proto__: base};
(o => { o.level = 11; })(child);
observe(child.run(1, 3));
const detached = child.run;
observe(detached(1, 3));
export const latest = 99;
