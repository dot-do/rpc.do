observe(1);
export const result = await Promise.resolve({
  value: 7,
  get then() {
    observe(this.value);
    throw 42;
  },
});
observe(result);
