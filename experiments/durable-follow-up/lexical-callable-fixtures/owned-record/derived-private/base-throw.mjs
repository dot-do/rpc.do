class Base {
  #slot;
  constructor(n) { this.#slot = n; throw 42; }
  baseRead(a) { return this.#slot + a; }
}
class Derived extends Base {
  #slot;
  constructor(n) { super(n + 2); this.#slot = n + 10; }
  ownRead(a) { return this.#slot + a; }
}
observe(7);
const child = new Derived(9);
export const latest = child.ownRead(1);
