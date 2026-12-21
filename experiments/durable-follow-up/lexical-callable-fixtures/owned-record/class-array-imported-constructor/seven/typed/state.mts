declare function observe(x: number): void;
observe(1);
await Promise.resolve(7);
observe(3);
export const ready = 7;
