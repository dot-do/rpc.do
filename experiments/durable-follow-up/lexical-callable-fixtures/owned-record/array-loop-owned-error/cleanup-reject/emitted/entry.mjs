const rows = [5, 8, 99];
const first = new TypeError('fixed', { cause: 7 });
const second = new TypeError('fixed', { cause: 7 });
for (const item of rows) {
    try {
        observe(item);
        await (item === 8 ? Promise.reject(first) : Promise.resolve(11));
        if (item === 99)
            break;
    }
    catch (reason) {
        observe(reason.cause);
        await Promise.resolve(21);
        observe(reason.name);
        if (reason === first)
            observe(61);
        if (reason === second)
            observe(62);
        throw reason;
    }
    finally {
        observe(70);
        await (item === 8 ? Promise.reject(99) : Promise.resolve(22));
        observe(71);
    }
}
export const latest = rows[1];
observe(latest);
//# sourceMappingURL=entry.mjs.map