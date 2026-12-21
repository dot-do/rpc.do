observe(3)
await Promise.resolve(4).then(x => x + 4).then(x => x + 5)
observe(33)
