class First {
  #slot;
  constructor(n) { this.#slot = n + 2; }
  read(a) { return this.#slot + a; }
}
const first = new First(7);
(o => { o.raw = 5; })(first);
const imitation = {__proto__:first};
observe(imitation.raw);
observe(first.read(1));
observe(imitation.read(1));
export const latest = imitation.raw;
