import { ready } from './state.mjs';
observe(ready);
class Point {
    constructor(initial) { this.raw = initial; }
    add(a, b) { return this.raw + a + b; }
}
function pair(a = 4, b = a + 3) {
    return a + a + b + arguments.length;
}
const point = new Point(7);
const empty = [];
const one = [,];
const sparse = [, 8];
const copy = [...sparse];
const total = point.add(1, 2);
observe(total);
export const copied = pair(...copy);
export const latest = pair(point.raw, ...empty);
export const withHole = pair(point.raw, ...one);
observe(latest);
//# sourceMappingURL=entry.mjs.map