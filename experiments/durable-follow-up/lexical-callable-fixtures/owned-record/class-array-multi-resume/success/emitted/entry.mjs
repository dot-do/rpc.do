class Point {
    constructor(x) { this.raw = x; }
    size(x, y) { return this.raw + x + y; }
}
function pair(a = 4, b = a + 3) {
    return a + a + b + arguments.length;
}
const point = new Point(7);
const hole = [,];
observe(point.size(2, 1));
await Promise.resolve(11);
point.raw = 2;
observe(pair(point.raw, ...hole));
await Promise.resolve(12);
point.raw = 0;
export const latest = pair(point.raw, ...hole);
observe(point.size(3, 1));
observe(latest);
//# sourceMappingURL=entry.mjs.map