const rows = {
    [Symbol.iterator]() {
        let n = 0;
        return {
            next() {
                observe(n + 10);
                if (n === 3)
                    return { done: true };
                n = n + 1;
                if (n === 2)
                    return { done: false, value: Promise.reject(42) };
                return { done: false, value: Promise.resolve(n) };
            },
            return() {
                observe(90);
                return { value: Promise.resolve(22) };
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
        break;
}
observe(latest);
//# sourceMappingURL=entry.mjs.map