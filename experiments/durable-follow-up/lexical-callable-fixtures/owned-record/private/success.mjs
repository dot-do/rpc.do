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
const peer = new First(11);
const alien = new Second(7);
(o => { o.raw = 5; })(first);
(o => { o.raw = 5; })(peer);
(o => { o.raw = 5; })(alien);
const borrowed = first.read;
peer.borrowed = borrowed;
observe(first.read(1));
observe(peer.borrowed(1));
observe(alien.read(1));
observe(peer.raw);
export const latest = peer.borrowed(2);
