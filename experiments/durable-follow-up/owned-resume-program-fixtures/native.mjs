const trace = [];
let reason, ports;
class Point {
  constructor(raw) { this.raw = raw; }
  size(a, b) { return this.raw + a + b; }
}
function pair(a = 4, b = a + 3) { return a + a + b + arguments.length; }
const point = new Point(7);
const empty=[], hole=[,];
const retained={ point, empty, hole };
trace.push(point.size(2, 1));
queueMicrotask(() => trace.push('pulse'));
try {
  await (process.argv[2] === 'success' ? Promise.resolve(1) : Promise.reject(42));
  if(point!==retained.point || empty!==retained.empty || hole!==retained.hole)throw Error("unexpected identity");
  point.raw = 0;
  ports = { omitted: pair(point.raw, ...empty), withHole: pair(point.raw, ...hole) };
  trace.push(point.size(3, 1), ports.withHole);
} catch (error) { reason = error; }
console.log(JSON.stringify({ trace, reason, ports }));
