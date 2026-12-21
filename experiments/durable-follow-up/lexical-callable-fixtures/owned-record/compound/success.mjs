const base = {
  get value() { observe(this.raw); return this.raw; },
  set value(v) { this.raw = v + 10; return 99; },
};
(o => { o.raw = 5; })(base);
const left = {__proto__:base};
const right = {__proto__:base};
(o => { o.raw = 7; })(left);
(o => { o.raw = 11; })(right);
const source = { get delta() { observe(90); return 1; } };
observe(left.value += source.delta);
observe(left.raw);
observe(right.raw);
observe(base.raw);
export const latest = right.value += 2;
