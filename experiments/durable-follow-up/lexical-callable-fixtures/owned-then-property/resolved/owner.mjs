observe(1);
export const result = await Promise.resolve({
  value: 7,
  get then() {
    observe(10);
    return function(resolve, reject) {
      observe(this.value);
      resolve(this.value);
      throw 42;
    };
  },
});
observe(result);
