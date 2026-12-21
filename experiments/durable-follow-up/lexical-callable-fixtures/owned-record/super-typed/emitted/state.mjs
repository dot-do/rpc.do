class Base {
    constructor(initial) { this.raw = initial; }
    value(a) { return this.raw + a; }
}
class Derived extends Base {
    constructor(initial) { super(initial + 2); this.extra = initial; }
    value(a) { return super.value(a + 1) + this.extra; }
}
const left = new Derived(7);
const right = new Derived(11);
observe(left.value(1));
observe(right.value(1));
export const total = right.value(2);
//# sourceMappingURL=state.mjs.map