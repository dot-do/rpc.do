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
      return() { observe(20); return {}; }
    };
  }
};
for (const value of iterable) {
  observe(value);
  break;
}
for (const value of iterable) {
  if (value === 1) continue;
  observe(value);
}
export const latest = 13;
