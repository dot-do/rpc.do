for (const item of values(10)) {
  observe(item);
  break;
}
function* values(cell) {
  try {
    yield cell + 1;
    yield cell + 2;
    return cell + 99;
  } finally {
    observe(cell);
  }
}
for (const item of values(20)) {
  observe(item);
}
export const latest = 7;
