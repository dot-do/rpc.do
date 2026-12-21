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
Promise.resolve(0).then(() => observe(10)).then(() => observe(11)).then(() => observe(12)).then(() => observe(13)).then(() => observe(14)).then(() => observe(15));
observe(1);
for await (const value of values(9)) {
  observe(value);
  throw 42;
}
observe(50);
export const latest = 7;
