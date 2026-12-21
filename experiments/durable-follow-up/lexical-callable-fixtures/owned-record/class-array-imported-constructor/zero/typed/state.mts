declare function observe(x: number): void;
observe(1);
await Promise.resolve(0);
observe(3);
export const ready = 0;
