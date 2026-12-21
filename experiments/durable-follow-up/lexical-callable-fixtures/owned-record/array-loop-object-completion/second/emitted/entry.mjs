const rows = [5, 8];
const first = { value: 7 };
const second = { value: 7 };
for (const item of rows) {
    try {
        observe(item);
        await (item === 5 ? Promise.reject(first) : Promise.reject(second));
    }
    catch (reason) {
        await Promise.resolve(21);
        if (reason === first) {
            observe(reason.value);
            first.value = 9;
            observe(reason.value);
            continue;
        }
        if (reason === second)
            observe(reason.value);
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