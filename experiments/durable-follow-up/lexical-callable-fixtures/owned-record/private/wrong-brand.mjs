class First {
  #slot;
  constructor(n) { this.#slot = n + 2; }
  read(a) { return this.#slot + a; }
}
class Second {
  #slot;
  constructor(n) { this.#slot = n + 2; }
  read(a) { return this.#slot + a; }
}
const first = new First(7);
const alien = new Second(7);
(o => { o.raw = 5; })(first);
(o => { o.raw = 5; })(alien);
observe(first.raw);
observe(alien.raw);
observe(first.read(1));
observe(alien.read(1));
const borrowed = first.read;
alien.borrowed = borrowed;
observe(alien.borrowed(1));
export const latest = alien.raw;
