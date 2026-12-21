const fixture = process.argv[2], trace = [];
const rows = [5, 8, 99];
queueMicrotask(() => {
  trace.push('pulse-1');
  queueMicrotask(() => trace.push('pulse-2'));
});
let output, reason;
try {
  for (const item of rows) {
    try {
      trace.push(item);
      await ((fixture === 'reject' || fixture === 'override') && item === 9 ?
        Promise.reject(42) : Promise.resolve(11));
      trace.push(60);
      if (item === 5) {
        rows[1] = 9;
        if (fixture === 'continue') continue;
      }
      if (fixture !== 'continue' && item === 9) break;
    } finally {
      trace.push(70);
      if (fixture === 'override' && item === 9) break;
    }
  }
  output = rows[1];
  trace.push(output);
} catch (error) { reason = error; }
console.log(JSON.stringify({trace,output,reason}));
