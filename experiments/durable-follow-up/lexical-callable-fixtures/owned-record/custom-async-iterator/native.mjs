const fixture = process.argv[2], trace = [], methods = [];
const observe = value => trace.push(value);
const rows = {
  [Symbol.asyncIterator]() {
    methods.push('open');
    let n = 0;
    return {
      async next() {
        methods.push('next');
        observe(n + 10);
        await (fixture === 'next-reject' ? Promise.reject(88) : Promise.resolve(11));
        observe(n + 20);
        if (n === 3) return {done:true};
        n++;
        return {done:false,value:n};
      },
      async return() {
        methods.push('return');
        observe(90);
        await (fixture === 'break-reject' || fixture === 'body-throw' ? Promise.reject(99) : Promise.resolve(22));
        observe(91);
        return {value:0};
      },
    };
  },
};
let latest=0, output, reason;
const pulses=Promise.resolve(0).then(()=>observe(80)).then(()=>observe(81)).then(()=>observe(82)).then(()=>observe(83)).then(()=>observe(84)).then(()=>observe(85));
try{
  for await (const item of rows) {
    observe(item);
    latest=item;
    if(item===2){
      if(fixture==='body-throw')throw 42;
      if(fixture!=='exhaust')break;
    }
  }
  output=latest;
  observe(latest);
}catch(error){reason=error}
await pulses;
console.log(JSON.stringify({trace,methods,output,reason,latest}));
