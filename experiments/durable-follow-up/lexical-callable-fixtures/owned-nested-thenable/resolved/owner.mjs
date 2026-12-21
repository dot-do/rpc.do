observe(1);
export const result = await Promise.resolve({
  value: 5,
  then(resolve, reject) {
    observe(this.value);
    resolve({
      value: 7,
      get then() {
        observe(10);
        return function(innerResolve, innerReject) {
          observe(this.value);
          innerResolve(this.value);
        };
      },
    });
    observe(9);
    reject(22);
    throw 42;
  },
});
observe(result);
