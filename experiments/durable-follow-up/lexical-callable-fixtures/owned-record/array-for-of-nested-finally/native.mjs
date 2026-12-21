const fixture = process.argv[2], trace = [];
const rows = [5, 8, 99];
function pulse(i) {
  queueMicrotask(() => {
    trace.push('pulse-' + i);
    if (i < 4) pulse(i + 1);
  });
}
pulse(1);
let output, reason;
try {
  for (const item of rows) {
    try {
      try {
        trace.push(item);
        await (fixture !== 'success' && item === 9 ? Promise.reject(42) : Promise.resolve(11));
        trace.push(60);
        if (item === 5) { rows[1] = 9; continue; }
        if (item === 9) break;
      } finally {
        trace.push(69);
        if ((fixture === 'inner-override' || fixture === 'outer-reject') && item === 9) break;
      }
    } finally {
      trace.push(70);
      await (fixture === 'outer-reject' && item === 9 ? Promise.reject(99) : Promise.resolve(22));
      trace.push(71);
    }
  }
  output = rows[1];
  trace.push(output);
} catch (error) { reason = error; }
console.log(JSON.stringify({trace,output,reason}));
