observe(2)
await Promise.reject(42).then(x => x + 4).then(x => x + 5)
observe(22)
