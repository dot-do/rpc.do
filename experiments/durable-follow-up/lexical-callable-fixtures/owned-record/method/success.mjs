function calc(a, b) { return a < b ? a + b + this.level : a; }
function replacement(a, b) { return a + b; }
const left = {};
const right = {};
(owner => { owner.level = 7; })(left);
(owner => { owner.level = 11; })(right);
left.compute = calc;
right.compute = calc;
const detached = left.compute;
observe(left.compute(1, 3));
observe(right.compute(1, 3));
observe(detached(3, 1));
left.compute = replacement;
observe(left.compute(1, 3));
observe(detached(3, 1));
export const latest = right.compute(2, 3);
