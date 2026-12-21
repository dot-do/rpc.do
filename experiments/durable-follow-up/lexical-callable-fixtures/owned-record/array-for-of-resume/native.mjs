const fixture = process.argv[2], trace = [];
const rows = [5, 8, 99];
queueMicrotask(() => {
  trace.push('pulse-1');
  queueMicrotask(() => trace.push('pulse-2'));
});
let output, reason;
try {
  for (const item of rows) {
    trace.push(item);
    if (fixture === 'skip' && item === 5) break;
    await (fixture === 'reject' && item === 9 ? Promise.reject(42) : Promise.resolve(11));
    if (item === 5) rows[1] = 9;
    if (fixture !== 'every' && item === 9) break;
  }
  output = rows[1];
  trace.push(output);
} catch (error) { reason = error; }
await Promise.resolve();
await Promise.resolve();
console.log(JSON.stringify({trace,output,reason}));
