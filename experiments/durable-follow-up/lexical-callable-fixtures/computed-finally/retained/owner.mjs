observe(1);
export const result = (await Promise.allSettled([
  Promise.resolve(10)
    .then(v => { observe(11); throw 43; })
    .finally(() => { observe(9); return Promise.resolve(99); })
    .then(v => { observe(31); return v + 0; }, r => { observe(32); throw r; }),
  Promise.resolve(20)
    .then(v => { observe(21); return v + 1; })
    .then(v => { observe(22); return v + 1; })
    .then(v => { observe(23); return v + 1; })
    .then(v => { observe(24); return v + 1; }),
]))[0].reason;
observe(result);
