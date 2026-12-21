function calc(a, b) { return a < b ? a + b + this.level : a; }
function shadow(a, b) { return a + b; }
const base = {};
(o => { o.level = 5; o.root = 8; })(base);
base.run = calc;
const middle = {__proto__: base};
const left = {__proto__: middle};
const right = {"__proto__": base};
(o => { o.level = 7; o.root = undefined; })(left);
(o => { o.level = 11; })(right);
const alias = left;
const detached = alias.run;
observe(alias.run(1, 3));
observe(right.run(1, 3));
observe(middle.run(1, 3));
observe(alias.root);
observe(right.root);
observe(detached(3, 1));
alias.run = shadow;
observe(left.run(1, 3));
observe(right.run(1, 3));
export const latest = base.run(2, 3);
