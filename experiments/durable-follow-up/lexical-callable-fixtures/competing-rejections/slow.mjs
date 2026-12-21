observe(1)
await Promise.resolve(20).then(x => Promise.reject(x + 1)).then(x => x + 8)
observe(11)
