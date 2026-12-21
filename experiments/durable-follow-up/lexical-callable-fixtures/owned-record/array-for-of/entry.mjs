const original = [1,2,3,4,5];
const alias = original;
for (const value of alias) {
  if (value === 1) {
    original[1] = 8;
    continue;
  }
  if (value === 8) original.length = 3;
  observe(value);
}
observe(original.length);
const sparse = [0,,5,9];
for (const value of sparse) {
  if (value === 5) break;
  observe(value);
}
observe(sparse.length);
const growing = [6];
for (const value of growing) {
  if (value === 6) growing[2] = 10;
  observe(value);
}
const empty = [];
for (const value of empty) observe(99);
export const latest = original[1];
