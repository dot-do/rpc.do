const fixture = process.argv[2], trace = [];
const rows = [5];
const it = rows.values();
trace.push(it.next().value);
queueMicrotask(() => trace.push('pulse'));
let output, reason;
try {
  await (fixture === 'failure' ? Promise.reject(42) : Promise.resolve(11));
  rows[1] = fixture === 'zero' ? 0 : 9;
  output = it.next().value;
  trace.push(output);
} catch (error) { reason = error; }
console.log(JSON.stringify({trace, output, reason}));
