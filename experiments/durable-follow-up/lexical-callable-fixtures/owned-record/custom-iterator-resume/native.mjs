const fixture = process.argv[2], trace = [];
const rows = {
  [Symbol.iterator]() {
    let n = 0;
    return {
      next() {
        trace.push(n + 10);
        if (fixture === 'next-throw' && n === 1) throw 88;
        if (n === 3) return {done:true};
        n++;
        return {done:false,value:n};
      },
      return() {
        trace.push(90);
        if (['break-throw','pending-throw','next-throw'].includes(fixture)) throw 99;
        return {value:0};
      },
    };
  },
};
const limit=fixture==='next-throw'?1:fixture==='exhaust'?3:2;
function pulse(i) {
  queueMicrotask(() => {
    trace.push('pulse-' + i);
    if (i < limit) pulse(i + 1);
  });
}
pulse(1);
let latest = 0, output, reason;
try {
  for (const item of rows) {
    trace.push(item);
    await (fixture === 'pending-throw' && item === 2 ? Promise.reject(42) : Promise.resolve(11));
    latest = item;
    if (fixture !== 'exhaust' && item === 2) break;
  }
  output=latest;
  trace.push(latest);
} catch (error) { reason = error; }
console.log(JSON.stringify({trace,output,reason,latest}));
