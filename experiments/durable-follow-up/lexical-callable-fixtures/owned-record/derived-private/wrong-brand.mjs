class Base {
  #slot;
  constructor(n) { this.#slot = n; }
  baseRead(a) { return this.#slot + a; }
}
class Derived extends Base {
  #slot;
  constructor(n) { super(n + 2); this.#slot = n + 2; }
  ownRead(a) { return this.#slot + a; }
}
const left = new Derived(7);
const plain = new Base(9);
observe(left.baseRead(1));
observe(left.ownRead(1));
observe(plain.baseRead(1));
const borrowed = left.ownRead;
plain.borrow = borrowed;
observe(plain.borrow(1));
export const latest = plain.baseRead(1);
