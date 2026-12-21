const base = {
  get value() { observe(this.raw); return this.raw; },
  set value(v) { this.raw = v; throw 43; },
};
const left = {__proto__:base};
(o => { o.raw = 7; })(left);
const source = { get delta() { observe(90); return 1; } };
observe(1);
left.value += source.delta;
export const latest = left.raw;
