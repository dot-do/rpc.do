function pair(a,b) { return a + a + b; }
const a = [9];
const tail = {get fail() { observe(this.raw); throw 42; }};
(o => { o.raw = 8; })(tail);
observe(7);
observe(pair(...a,tail.fail));
export const latest = 99;
