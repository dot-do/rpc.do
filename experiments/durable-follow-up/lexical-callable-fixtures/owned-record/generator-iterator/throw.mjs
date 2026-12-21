function* values(cell) {
  try {
    yield cell + 1;
    yield cell + 2;
    return cell + 99;
  } finally {
    observe(cell);
  }
}
for (const item of values(30)) {
  observe(item);
  if (item === 32) throw 42;
}
export const latest = 7;
