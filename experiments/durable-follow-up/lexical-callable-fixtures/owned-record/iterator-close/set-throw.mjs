const target = [9];
Object.defineProperty(target,'0',{writable:false});
const iterable = {
  [Symbol.iterator]() {
    let state = 0;
    return {
      next() {
        observe(state);
        if (state === 2) return {done:true};
        state = state + 1;
        return {done:false,value:state};
      },
      return() { observe(20); throw 77; }
    };
  }
};
for (const value of iterable) {
  observe(value);
  target[0] = 4;
}
export const latest = 13;
