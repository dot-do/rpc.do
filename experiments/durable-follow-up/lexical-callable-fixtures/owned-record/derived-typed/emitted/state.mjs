class Base {
    constructor(initial) { this.raw = initial; }
    getValue(a) { return this.raw + a; }
}
class Derived extends Base {
    constructor(initial) { super(initial + 2); this.extra = initial; }
    combined(a) { return this.raw + this.extra + a; }
}
const left = new Derived(7);
const right = new Derived(11);
observe(left.getValue(0));
observe(right.getValue(0));
export const total = right.combined(2);
//# sourceMappingURL=state.mjs.map