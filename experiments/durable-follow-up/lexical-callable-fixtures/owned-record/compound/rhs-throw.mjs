const base = {
  get value() { observe(this.raw); return this.raw; },
  set value(v) { this.raw = v; },
};
const left = {__proto__:base};
(o => { o.raw = 7; })(left);
const source = { get delta() { observe(90); throw 42; } };
observe(1);
observe(left.value += source.delta);
export const latest = left.raw;
