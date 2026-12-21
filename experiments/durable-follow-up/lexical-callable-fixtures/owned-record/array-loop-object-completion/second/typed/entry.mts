declare function observe(value: number): void;
const rows = [5, 8];
const first = { value: 7 };
const second = { value: 7 };
for (const item of rows) {
  try {
    observe(item);
    await (item === 5 ? Promise.reject(first) : Promise.reject(second));
  } catch (reason) {
    await Promise.resolve(21);
    if (reason === first) {
      observe((reason as { value: number }).value);
      first.value = 9;
      observe((reason as { value: number }).value);
      continue;
    }
    if (reason === second) observe((reason as { value: number }).value);
    throw reason;
  } finally {
    observe(70);
    await Promise.resolve(22);
    observe(71);
  }
}
export const latest = rows[1]!;
observe(latest);
