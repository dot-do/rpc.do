const rows = [5, 8];
const record = { value: 17 };
for (const item of rows) {
    try {
        observe(item);
        await (item === 5 ? Promise.reject(0) : Promise.reject(record));
    }
    catch (reason) {
        await Promise.resolve(21);
        if (reason === 0) {
            observe(41);
            continue;
        }
        if (reason === record) {
            observe(reason.value);
        }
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