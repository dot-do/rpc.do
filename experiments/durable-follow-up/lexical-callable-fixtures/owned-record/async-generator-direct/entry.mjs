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
const generator = values(9);
const first = generator.next(90);
const close = generator.return(23);
const last = generator.next(88);
observe(1);
const yielded = await first;
observe(yielded.value);
observe(yielded.done);
const stopped = await close;
observe(stopped.value);
observe(stopped.done);
const exhausted = await last;
observe(exhausted.value);
observe(exhausted.done);
observe(50);
export const latest = stopped.value;
