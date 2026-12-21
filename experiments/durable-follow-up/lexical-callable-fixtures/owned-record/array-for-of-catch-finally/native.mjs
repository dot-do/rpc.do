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
      trace.push(item);
      await (fixture !== 'success' && item === 9 ?
        Promise.reject(fixture === 'continue' ? 42 : 43) : Promise.resolve(11));
      trace.push(60);
      if (item === 5) { rows[1] = 9; continue; }
      if (item === 9) break;
    } catch (error) {
      trace.push(error);
      if (error === 42) continue;
      throw error + 1;
    } finally {
      trace.push(70);
      await (fixture === 'cleanup-reject' && item === 9 ? Promise.reject(99) : Promise.resolve(22));
      trace.push(71);
    }
  }
  output = rows[1];
  trace.push(output);
} catch (error) { reason = error; }
console.log(JSON.stringify({trace,output,reason}));
