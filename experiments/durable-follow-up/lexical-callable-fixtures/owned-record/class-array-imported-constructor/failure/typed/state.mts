declare function observe(x: number): void;
observe(1);
await Promise.reject(42);
observe(3);
export const ready = 7;
