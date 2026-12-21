function old(a, b) { return a + b + this.bias; }
function replacement(a, b) { return a + b + this.bias; }
const owner = {};
(o => { o.bias = 5; })(owner);
owner.run = old;
(o => { o.run = 9; })(owner);
observe(owner.run((owner.run = replacement, 1), 2));
export const latest = 99;
