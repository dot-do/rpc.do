function* values(cell) {
  try {
    cell = yield cell;
    cell = yield cell;
    return cell;
  } finally {
    observe(cell);
  }
}
const a = values(5);
const first = a.next(99);
observe(first.value);
observe(first.done);
const missing = a.next();
observe(missing.value);
observe(missing.done);
const stop = a.return(null);
observe(stop.value);
observe(stop.done);
const repeated = a.next(8);
observe(repeated.value);
observe(repeated.done);
const closed = a.return(7);
observe(closed.value);
const b = values(9);
const firstB = b.next(null);
observe(firstB.value);
const nullable = b.next(null);
observe(nullable.value);
observe(nullable.done);
const end = b.next(0);
observe(end.done);
const c = values(12);
const unborn = c.return(8);
observe(unborn.value);
export const latest = end.value;
