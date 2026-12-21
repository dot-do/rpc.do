observe(1);
export const result = await Promise.any([
  Promise.resolve(10)
    .then(v => { observe(11); throw 43; })
    .finally(() => { observe(9); return Promise.reject(42); })
    .then(v => { observe(31); return v + 0; }, r => { observe(32); throw r; }),
  Promise.resolve(20)
    .then(v => { observe(21); return v + 1; })
    .then(v => { observe(22); return v + 1; })
    .then(v => { observe(23); return v + 1; })
    .then(v => { observe(24); throw 41; }),
]).catch(error => error.errors[0]);
observe(result);
