class Base {
    #slot;
    constructor(n) { this.#slot = n; }
    baseRead(a) { return this.#slot + a; }
}
class Derived extends Base {
    #slot;
    constructor(n) { super(n + 2); this.#slot = n + 10; }
    ownRead(a) { return this.#slot + a; }
    combined(a) { return super.baseRead(a) + this.#slot; }
}
const left = new Derived(7);
const right = new Derived(11);
observe(left.baseRead(1));
observe(right.ownRead(1));
export const total = right.combined(2);
//# sourceMappingURL=state.mjs.map