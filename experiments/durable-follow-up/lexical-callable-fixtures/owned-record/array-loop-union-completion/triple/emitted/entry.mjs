const rows = [5, 8, 9];
const record = { value: 17 };
const first = Symbol('shared label');
const second = Symbol('shared label');
const table = { [first]: 27, [second]: 29 };
for (const item of rows) {
    try {
        observe(item);
        await (item === 5 ? Promise.reject(0) : item === 8 ? Promise.reject(record) : Promise.reject(second));
    }
    catch (reason) {
        await Promise.resolve(21);
        if (reason === 0) {
            observe(41);
            continue;
        }
        if (reason === record) {
            observe(reason.value);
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