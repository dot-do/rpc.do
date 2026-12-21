const base = {
  get value() { return this.raw; },
  set value(v) { this.raw = v + 1; return 99; },
  set only(v) { this.raw = v; },
};
(o => { o.raw = 5; })(base);
const left = {__proto__:base};
const right = {__proto__:base};
const source = { get fresh() { observe(88); return 7; } };
observe(left.value = source.fresh);
observe(left.value);
observe(right.value);
right.value = 11;
observe(right.value);
observe(left.only);
left.only = 13;
observe(left.value);
observe(left.raw = 19);
observe(right.raw);
export const latest = base.value;
