declare function observe(x: number): void;
class First {
  #slot: number;
  constructor(n: number) { this.#slot = n + 2; }
  read(a: number): number { return this.#slot + a; }
}
const first = new First(7);
const peer = new First(11);
observe(first.read(1));
observe(peer.read(1));
export const total = peer.read(2);
