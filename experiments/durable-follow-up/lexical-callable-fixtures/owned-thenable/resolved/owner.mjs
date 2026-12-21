observe(1);
export const result = await Promise.resolve({
  value: 7,
  then(resolve, reject) {
    observe(this.value);
    resolve(this.value);
    reject(22);
    observe(9);
    throw 42;
  }
});
observe(result);
