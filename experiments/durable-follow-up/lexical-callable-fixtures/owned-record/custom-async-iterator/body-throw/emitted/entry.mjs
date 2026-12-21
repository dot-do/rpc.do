const rows = {
    [Symbol.asyncIterator]() {
        let n = 0;
        return {
            async next() {
                observe(n + 10);
                await Promise.resolve(11);
                observe(n + 20);
                if (n === 3)
                    return { done: true };
                n = n + 1;
                return { done: false, value: n };
            },
            async return() {
                observe(90);
                await Promise.reject(99);
                observe(91);
                return { value: 0 };
            },
        };
    },
};
export let latest = 0;
Promise.resolve(0).then(() => observe(80)).then(() => observe(81)).then(() => observe(82)).then(() => observe(83)).then(() => observe(84)).then(() => observe(85));
for await (const item of rows) {
    observe(item);
    latest = item;
    if (item === 2)
        throw 42;
}
observe(latest);
//# sourceMappingURL=entry.mjs.map