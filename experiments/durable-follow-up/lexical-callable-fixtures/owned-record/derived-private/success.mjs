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
const plain = new Base(3);
observe(left.baseRead(1));
observe(left.ownRead(1));
observe(right.combined(1));
const baseBorrow = plain.baseRead;
right.borrow = baseBorrow;
observe(right.borrow(2));
const ownBorrow = left.ownRead;
right.borrow = ownBorrow;
observe(right.borrow(2));
export const latest = left.combined(2);
