function old(a, b) { return a + b + this.bias + old.extra; }
function replacement(a, b) { return a + b + this.bias + replacement.extra; }
const owner = {};
(o => { o.bias = 5; o.first = 1; o.second = 2; })(owner);
(f => { f.extra = 7; })(old);
(f => { f.extra = 11; })(replacement);
owner.run = old;
observe(owner.run((owner.run = replacement, owner.first), owner.second));
export const latest = owner.run(owner.first, owner.second);
