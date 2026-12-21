declare function observe(value: number): void;
const rows = [5];
const it = rows.values();
const first = it.next().value!;
observe(first);
await Promise.resolve(11);
rows[1] = 9;
export const latest = it.next().value!;
observe(latest);
