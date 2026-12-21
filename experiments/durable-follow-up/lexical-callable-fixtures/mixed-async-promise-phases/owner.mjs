observe(1);
export const result = (await Promise.allSettled([
  (async () => {
    observe(3);
    try {
      return {
        value: 7,
        get then() {
          observe(5);
          return function(resolve, reject) {
            observe(this.value);
            reject(42);
          };
        },
      };
    } catch (error) {
      observe(14);
      return error + 1;
    }
  })().then(v => { observe(11); return v + 1; }, e => { observe(12); throw e; }),
  (async () => {
    observe(30);
    try {
      return await {
        value: 70,
        get then() {
          observe(50);
          return function(resolve, reject) {
            observe(this.value);
            reject(52);
          };
        },
      };
    } catch (error) {
      observe(54);
      return error + 1;
    }
  })().then(v => { observe(51); return v + 1; }, e => { observe(53); throw e; }),
]))[0].reason;
observe(result);
