class Point {
    constructor(initial) { this.raw = initial; }
    add(a, b) { return this.raw + a + b; }
}
const left = new Point(7);
const right = new Point(11);
observe(left.add(1, 2));
observe(right.add(1, 2));
export const total = right.add(2, 3);
//# sourceMappingURL=state.mjs.map