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
const generator = values(9);
const first = generator.next(90);
const second = generator.next(88);
const close = generator.return(23);
observe(1);
const yielded = await first;
observe(yielded.value);
observe(yielded.done);
const next = await second;
observe(next.value);
observe(next.done);
const stopped = await close;
observe(stopped.value);
observe(stopped.done);
observe(50);
export const latest = stopped.value;
