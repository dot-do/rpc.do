const iterable = {
  [Symbol.iterator]() {
    let state = 0;
    return {
      next() {
        observe(state);
        if (state === 1) throw 31;
        state = state + 1;
        return {done:false,value:state};
      },
      return() { observe(20); throw 77; }
    };
  }
};
for (const value of iterable) observe(value);
export const latest = 13;
