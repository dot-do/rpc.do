observe(3)
await Promise.reject(73).then(x => x + 1).then(x => x + 2)
observe(33)
