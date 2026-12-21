const trace = [];
let reason, ports;
class Point {
  constructor(raw) { this.raw = raw; }
  size(a, b) { return this.raw + a + b; }
}
function pair(a = 4, b = a + 3) { return a + a + b + arguments.length; }
const point = new Point(7);
trace.push(point.size(2, 1));
queueMicrotask(() => trace.push('pulse'));
try {
  await (process.argv[2] === 'success' ? Promise.resolve(1) : Promise.reject(42));
  point.raw = 0;
  ports = { omitted: pair(point.raw, ...[]), withHole: pair(point.raw, ...[,]) };
  trace.push(point.size(3, 1), ports.withHole);
} catch (error) { reason = error; }
console.log(JSON.stringify({ trace, reason, ports }));
