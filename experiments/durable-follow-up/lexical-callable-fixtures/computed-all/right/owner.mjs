observe(1);
export const result = (await Promise.all([
  Promise.resolve(10)
    .then(v => { observe(11); return v + 1; })
    .then(v => { observe(12); return v + 1; })
    .then(v => { observe(13); return v + 1; }),
  Promise.resolve(20).then(v => { observe(21); return v + 1; }),
]))[1];
observe(result);
