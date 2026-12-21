observe(1);
export const result = (await Promise.resolve({value: 9, then: 0})).value;
observe(result);
