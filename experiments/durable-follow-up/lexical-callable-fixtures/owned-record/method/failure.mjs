function calc(a, b) { return a < b ? a + b + this.level : a; }
const owner = {};
(o => { o.level = 7; })(owner);
owner.compute = calc;
const detached = owner.compute;
observe(owner.compute(1, 3));
observe(detached(3, 1));
observe(detached(1, 3));
export const latest = 99;
