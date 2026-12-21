const rows = {
    [Symbol.iterator]() {
        let n = 0;
        return {
            next() {
                observe(n + 10);
                if (n === 1)
                    throw 88;
                if (n === 3)
                    return { done: true };
                n = n + 1;
                return { done: false, value: n };
            },
            return() { observe(90); throw 99; },
        };
    },
};
export let latest = 0;
for (const item of rows) {
    observe(item);
    await (item === 0 ? Promise.reject(42) : Promise.resolve(11));
    latest = item;
    if (item === 2)
        break;
}
observe(latest);
//# sourceMappingURL=entry.mjs.map