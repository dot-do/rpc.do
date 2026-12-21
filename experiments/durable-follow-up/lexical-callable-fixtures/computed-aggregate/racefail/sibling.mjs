observe(2);
await Promise.resolve(3).then(value => value + 1);
observe(4);
