const fixture = process.argv[2], trace = [], methods = [];
const observe = value => trace.push(value);
const rows = {
  [Symbol.iterator]() {
    methods.push('open');
    let n = 0;
    return {
      next() {
        methods.push('next');
        observe(n + 10);
        if (n === 3) return {done:true};
        n++;
        return {done:false,value:fixture==='value-reject'&&n===2?Promise.reject(42):Promise.resolve(n)};
      },
      return() {
        methods.push('return');
        observe(90);
        return {value:fixture==='return-reject'||fixture==='body-throw'?Promise.reject(77):Promise.resolve(22)};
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
      if(fixture==='body-throw')throw 43;
      if(fixture!=='exhaust')break;
    }
  }
  output=latest;
  observe(latest);
}catch(error){reason=error}
await pulses;
console.log(JSON.stringify({trace,methods,output,reason,latest}));
