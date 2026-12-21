const base = { get points() { observe(this.raw); return this.raw; } };
const child = {__proto__:base};
(o => { o.raw = 8; })(child);
(o => { o.points = 99; })(child);
export const latest = child.points;
