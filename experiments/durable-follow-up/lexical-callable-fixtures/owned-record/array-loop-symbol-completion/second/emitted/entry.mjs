const rows = [5, 8];
const first = Symbol('equal label');
const second = Symbol('equal label');
const table = { [first]: 7, [second]: 9 };
for (const item of rows) {
    try {
        observe(item);
        await (item === 5 ? Promise.reject(first) : Promise.reject(second));
    }
    catch (reason) {
        await Promise.resolve(21);
        if (reason === first) {
            observe(table[reason]);
            continue;
        }
        if (reason === second)
            observe(table[reason]);
        throw reason;
    }
    finally {
        observe(70);
        await Promise.resolve(22);
        observe(71);
    }
}
export const latest = rows[1];
observe(latest);
//# sourceMappingURL=entry.mjs.map