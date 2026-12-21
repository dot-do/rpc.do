observe(1);
export const result = (await Promise.allSettled([
  (async () => {
    observe(3);
    try {
      return await {
        value: 7,
        get then() {
          observe(5);
          return function(resolve, reject) {
            observe(this.value);
            resolve(this.value);
          };
        },
      };
    } catch (error) {
      observe(14);
      return error + 1;
    }
  })().then(v => { observe(11); return v + 1; }, e => { observe(12); throw e; }),
  Promise.resolve(20)
    .then(v => { observe(21); return v + 1; })
    .then(v => { observe(22); return v + 1; }),
]))[0].value;
observe(result);
