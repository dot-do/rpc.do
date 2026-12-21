observe(1)
await Promise.reject(61).then(x => Promise.resolve(x + 2)).then(x => x + 3)
observe(11)
