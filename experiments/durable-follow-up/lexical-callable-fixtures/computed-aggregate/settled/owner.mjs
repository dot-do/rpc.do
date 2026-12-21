observe(1);
export const result = (await Promise.allSettled([
  Promise.resolve(10)
    .then(v => { observe(11); return v + 1; })
    .then(v => { observe(12); return v + 1; })
    .then(v => { observe(13); throw 43; }),
  Promise.resolve(20).then(v => { observe(21); return v + 1; }),
]))[0].status === "fulfilled";
observe(result);
