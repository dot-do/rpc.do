async function* values(cell) {
  try {
    cell = await Promise.resolve(4);
    yield cell;
    yield cell + 1;
    return cell;
  } finally {
    observe(cell);
  }
}
Promise.resolve(0).then(() => observe(10)).then(() => observe(11)).then(() => observe(12)).then(() => observe(13)).then(() => observe(14)).then(() => observe(15)).then(() => observe(16)).then(() => observe(17));
observe(1);
for await (const value of values(9)) {
  observe(value);
  continue;
}
observe(50);
export const latest = 7;
