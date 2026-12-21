const first = Symbol('same');
const second = Symbol('same');
let key = first;
function left(n) { return n + 7; }
function right(n) { return n + 11; }
const data = {};
const methods = {};
data[first] = 2;
data[second] = 3;
data[1] = 5;
observe(data[first]);
observe(data[second]);
observe(data['1']);
data['1'] = 6;
observe(data[1]);
methods[first] = left;
methods[second] = right;
observe(methods[key]((key = second, 1)));
observe(methods[key](1));
export const latest = methods[second](2);
