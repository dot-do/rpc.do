observe(1);
export const result = (await Promise.allSettled([
  (async () => {
    observe(3);
    return {
      value: 7,
      get then() {
        observe(5);
        return function(resolve, reject) {
          observe(this.value);
          reject(42);
          throw 44;
        };
      },
    };
  })().then(v => { observe(11); return v + 1; }).catch(e => { observe(14); return e + 1; }),
  Promise.resolve(20)
    .then(v => { observe(21); return v + 1; })
    .then(v => { observe(22); return v + 1; }),
]))[0].value;
observe(result);
