observe(1)
await Promise.resolve(2).then(x => x + 1).then(x => Promise.resolve(x + 2)).then(x => x + 3)
observe(11)
