export function total(a: number, b: number): number {
  return a < b ? a + b + total.base : a;
}
export namespace total {
  export const base = 7;
}
