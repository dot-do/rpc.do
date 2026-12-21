const trace = [];
let reason, output;
class Point {
  constructor(raw) { this.raw = raw; }
  size(a, b) { return this.raw + a + b; }
}
function pair(a = 4, b = a + 3) { return a + a + b + arguments.length; }
const point = new Point(7);
const hole = [,];
trace.push(point.size(2, 1));
queueMicrotask(() => {
  trace.push('pulse-1');
  queueMicrotask(() => trace.push('pulse-2'));
});
try {
  await (process.argv[2] === 'first-reject' ? Promise.reject(41) : Promise.resolve(11));
  point.raw = 2;
  trace.push(pair(point.raw, ...hole));
  await (process.argv[2] === 'second-reject' ? Promise.reject(42) : Promise.resolve(12));
  point.raw = 0;
  output = pair(point.raw, ...hole);
  trace.push(point.size(3, 1), output);
} catch (error) { reason = error; }
// Observe the second checkpoint even when first rejection already ran catch.
await Promise.resolve();
console.log(JSON.stringify({ trace, reason, output }));
