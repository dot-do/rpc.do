class Point {
    constructor(x) { this.raw = x; }
    size(x, y) { return this.raw + x + y; }
}
function pair(a = 4, b = a + 3) {
    return a + a + b + arguments.length;
}
const point = new Point(7);
const empty = [];
const hole = [,];
observe(point.size(2, 1));
await Promise.resolve(1);
point.raw = 0;
export const omitted = pair(point.raw, ...empty);
export const withHole = pair(point.raw, ...hole);
observe(point.size(3, 1));
observe(withHole);
//# sourceMappingURL=entry.mjs.map