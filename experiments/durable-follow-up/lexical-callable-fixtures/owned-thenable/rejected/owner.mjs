observe(1);
export const result = await Promise.resolve({
  value: 7,
  then(resolve, reject) {
    observe(this.value);
    reject(22);
    resolve(this.value);
    observe(9);
    throw 42;
  }
});
observe(result);
