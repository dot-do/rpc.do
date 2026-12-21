function pair(a = 4, b = a + 3) { return a + a + b + arguments.length; }
const explicit = [undefined,8];
const sparse = [,8];
const short = [4];
const absent = [];
const zero = [0,0];
const side = {get tail() { observe(this.x); return this.x; }};
(o => { o.x = 0; })(side);
observe(pair(...explicit));
observe(pair(...sparse));
observe(pair(...short));
observe(pair(...absent));
observe(pair(...zero));
observe(pair(...short,side.tail));
export const latest = pair(...short);
