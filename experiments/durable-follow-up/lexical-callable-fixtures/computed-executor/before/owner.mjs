observe(1);
export const result = (await Promise.allSettled([
  new Promise((resolve, reject) => {
    observe(3);
    throw 42;
    resolve(7);
    observe(4);
  }).then(v => { observe(11); return v + 1; }, e => { observe(12); throw e; }),
  new Promise((resolve, reject) => {
    observe(5);
    resolve(20);
  }).then(v => { observe(21); return v + 1; }),
]))[0].reason;
observe(result);
